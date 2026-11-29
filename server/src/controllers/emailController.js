import prisma from '../utils/prisma.js';
import { generateReplyToken, sendExternalEmail } from '../services/emailService.js';

const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

// Helper: construct a virtual sender object for external-origin emails (senderId is null)
const resolveSender = (email) =>
  email.sender || (email.externalSenderEmail
    ? { id: null, name: email.externalSenderName || email.externalSenderEmail, email: email.externalSenderEmail, verified: false }
    : null);

// Helper: base select for email with sender, recipients, attachments, per-user flags
const emailSelect = (userId) => ({
  id: true,
  subject: true,
  body: true,
  isDraft: true,
  sentAt: true,
  externalSenderEmail: true,
  externalSenderName: true,
  sender: {
    select: { id: true, name: true, email: true, verified: true },
  },
  recipients: {
    include: {
      recipient: {
        select: { id: true, name: true, email: true, verified: true },
      },
    },
  },
  attachments: {
    select: { id: true, filename: true, mimeType: true, size: true },
  },
  stars: {
    where: { userId },
    select: { id: true },
  },
  deletes: {
    where: { userId },
    select: { id: true },
  },
});

// Shape raw email record into a clean response object
const shapeEmail = (email, userId) => ({
  ...email,
  sender: resolveSender(email),
  isStarred: email.stars?.length > 0,
  isDeleted: email.deletes?.length > 0,
  stars: undefined,
  deletes: undefined,
});

// ─── Send email ─────────────────────────────────────────────────────────────

export const sendEmail = async (req, res) => {
  try {
    const {
      to, cc, bcc, subject, body,
      attachments: rawAttachments = [],
      payToReplyEnabled = false,
      replyFee = 0,
    } = req.body;
    const senderId        = req.user.id;
    const senderName      = req.user.name;
    const senderUsername  = req.user.email.split('@')[0];

    // Fetch smtpPassword — not exposed in req.user by default
    const senderRecord    = await prisma.user.findUnique({
      where: { id: senderId },
      select: { smtpPassword: true },
    });
    const senderSmtpPassword = senderRecord?.smtpPassword || null;

    if (!to || to.length === 0) {
      return res.status(400).json({ error: 'At least one recipient is required' });
    }
    if (!subject || !subject.trim()) {
      return res.status(400).json({ error: 'Subject is required' });
    }

    const fee = payToReplyEnabled ? Math.max(0, parseFloat(replyFee) || 0) : 0;

    // Create the email (now stores pay-to-reply settings)
    const email = await prisma.email.create({
      data: {
        subject,
        body: body || '',
        senderId,
        isDraft: false,
        payToReplyEnabled: !!payToReplyEnabled,
        replyFee: fee,
        attachments: {
          create: rawAttachments.map((a) => ({
            filename: a.filename,
            mimeType: a.mimeType,
            size: a.size,
            data: a.data,
          })),
        },
      },
    });

    // Resolve recipients — separate internal (registered + contact) from external
    const unknownEmails = [];       // registered but NOT an approved contact
    const externalRecipients = []; // not registered on Pmail at all → pay-to-reply
    const recipientRows = [];

    const resolveRecipients = async (emails, type) => {
      for (const recipientEmail of emails) {
        const user = await prisma.user.findUnique({ where: { email: recipientEmail } });
        if (user) {
          // Check if contact relationship exists and is not expired
          if (user.id !== senderId) {
            const contact = await prisma.contact.findUnique({
              where: { userId_contactId: { userId: senderId, contactId: user.id } },
            });
            if (!contact) {
              unknownEmails.push(recipientEmail);
              continue; // not a contact — skip
            }
            // Check expiry against recipient's chatExpiryMonths setting
            const recipient = await prisma.user.findUnique({
              where: { id: user.id },
              select: { chatExpiryMonths: true },
            });
            if (recipient.chatExpiryMonths !== null) {
              const lastActivity = contact.lastEmailAt || contact.approvedAt;
              const expiry = new Date(lastActivity);
              expiry.setMonth(expiry.getMonth() + recipient.chatExpiryMonths);
              if (new Date() > expiry) {
                await prisma.email.delete({ where: { id: email.id } });
                return res.status(403).json({
                  error: `Your chat access to ${recipientEmail} has expired. Send a new Knocc request to reconnect.`,
                  expired: true,
                  recipientEmail,
                });
              }
            }
          }
          recipientRows.push({ emailId: email.id, recipientId: user.id, type });
        } else {
          // Not a registered Pmail user → external recipient (pay-to-reply)
          externalRecipients.push({ email: recipientEmail, type });
        }
      }
    };

    await resolveRecipients(to, 'TO');
    if (cc?.length) await resolveRecipients(cc, 'CC');
    if (bcc?.length) await resolveRecipients(bcc, 'BCC');

    // Create EmailRecipient rows for internal recipients
    if (recipientRows.length > 0) {
      await prisma.emailRecipient.createMany({ data: recipientRows });
    }

    // ── Handle external recipients via pay-to-reply (SMTP) ──────────────────
    const externalToRecipients  = externalRecipients.filter((r) => r.type === 'TO');
    const externalCcRecipients  = externalRecipients.filter((r) => r.type === 'CC');
    const externalBccRecipients = externalRecipients.filter((r) => r.type === 'BCC');

    // If no TO recipient was resolved at all (neither internal nor external), abort
    const resolvedTo = recipientRows.filter((r) => r.type === 'TO');
    if (resolvedTo.length === 0 && externalToRecipients.length === 0) {
      // Clean up the orphaned email record
      await prisma.email.delete({ where: { id: email.id } });
      return res.status(422).json({
        error: 'None of the recipients are registered on Pmail',
        unknownRecipients: unknownEmails,
      });
    }

    if (externalToRecipients.length > 0 || externalCcRecipients.length > 0 || externalBccRecipients.length > 0) {
      const replyUrlBase = `${CLIENT_URL}/?reply=`;

      // Create a pay-to-reply invitation and send the email for each external TO recipient.
      // CC and BCC recipients receive the same message via SMTP headers but do not
      // get their own invitation (only the TO recipient can trigger a paid reply).
      for (const ext of externalToRecipients) {
        const replyToken = generateReplyToken();

        await prisma.payToReplyInvitation.create({
          data: {
            emailId: email.id,
            senderId,
            externalEmail: ext.email,
            replyFee: fee,
            replyToken,
            status: 'PENDING',
          },
        });

        try {
          await sendExternalEmail({
            to: ext.email,
            cc:  externalCcRecipients.map((r) => r.email),
            bcc: externalBccRecipients.map((r) => r.email),
            senderName,
            senderUsername,
            senderSmtpPassword,
            subject,
            body: body || '',
            replyUrl: `${replyUrlBase}${replyToken}`,
            replyFee: fee,
          });
        } catch (emailErr) {
          console.error(`Failed to send external email to ${ext.email}:`, emailErr.message);
          // The invitation is still created — the recipient can't reply yet,
          // but we don't fail the whole request.
        }
      }

      // If there are only external CC/BCC recipients (no external TO), send a single
      // email addressed to those recipients without a reply token.
      if (externalToRecipients.length === 0 && (externalCcRecipients.length > 0 || externalBccRecipients.length > 0)) {
        const [firstCc, ...restCc] = externalCcRecipients.map((r) => r.email);
        const toAddr = firstCc || externalBccRecipients[0].email;
        const remainingCc = firstCc ? restCc : [];
        const bccAddrs = firstCc
          ? externalBccRecipients.map((r) => r.email)
          : externalBccRecipients.slice(1).map((r) => r.email);

        try {
          await sendExternalEmail({
            to: toAddr,
            cc:  remainingCc,
            bcc: bccAddrs,
            senderName,
            senderUsername,
            senderSmtpPassword,
            subject,
            body: body || '',
            replyUrl: `${replyUrlBase}`,
            replyFee: 0,
          });
        } catch (emailErr) {
          console.error(`Failed to send external email to CC/BCC recipients:`, emailErr.message);
        }
      }
    }

    // Refresh lastEmailAt for contact records between sender and each TO/CC recipient
    const recipientUserIds = recipientRows.map((r) => r.recipientId);
    if (recipientUserIds.length > 0) {
      await prisma.contact.updateMany({
        where: {
          OR: [
            { userId: senderId, contactId: { in: recipientUserIds } },
            { userId: { in: recipientUserIds }, contactId: senderId },
          ],
        },
        data: { lastEmailAt: new Date() },
      });
    }

    const allExternalEmails = externalRecipients.map((r) => r.email);
    res.status(201).json({
      message: 'Email sent successfully',
      email,
      unknownRecipients: unknownEmails.length > 0 ? unknownEmails : undefined,
      externalRecipients: allExternalEmails.length > 0 ? allExternalEmails : undefined,
    });
  } catch (error) {
    console.error('Send email error:', error);
    res.status(500).json({ error: 'Failed to send email' });
  }
};

// ─── Drafts ──────────────────────────────────────────────────────────────────

export const saveDraft = async (req, res) => {
  try {
    const { id, to, cc, bcc, subject, body, attachments: rawAttachments = [] } = req.body;
    const senderId = req.user.id;

    if (id) {
      // Update existing draft
      const existing = await prisma.email.findFirst({
        where: { id, senderId, isDraft: true },
      });
      if (!existing) {
        return res.status(404).json({ error: 'Draft not found' });
      }

      // Replace attachments
      await prisma.attachment.deleteMany({ where: { emailId: id } });

      const draft = await prisma.email.update({
        where: { id },
        data: {
          subject: subject || '',
          body: body || '',
          sentAt: new Date(),
          attachments: {
            create: rawAttachments.map((a) => ({
              filename: a.filename,
              mimeType: a.mimeType,
              size: a.size,
              data: a.data,
            })),
          },
        },
      });

      // Replace recipient hints (we store them even for drafts so we can restore To/CC/BCC)
      await prisma.emailRecipient.deleteMany({ where: { emailId: id } });
      await saveRecipientHints(draft.id, to, cc, bcc);

      return res.json({ message: 'Draft updated', draft });
    }

    // Create new draft
    const draft = await prisma.email.create({
      data: {
        subject: subject || '',
        body: body || '',
        senderId,
        isDraft: true,
        attachments: {
          create: rawAttachments.map((a) => ({
            filename: a.filename,
            mimeType: a.mimeType,
            size: a.size,
            data: a.data,
          })),
        },
      },
    });

    await saveRecipientHints(draft.id, to, cc, bcc);

    res.status(201).json({ message: 'Draft saved', draft });
  } catch (error) {
    console.error('Save draft error:', error);
    res.status(500).json({ error: 'Failed to save draft' });
  }
};

// Store To/CC/BCC as recipients (resolved only for registered users)
async function saveRecipientHints(emailId, to, cc, bcc) {
  const rows = [];
  const addHints = async (emails, type) => {
    if (!emails?.length) return;
    for (const e of emails) {
      const user = await prisma.user.findUnique({ where: { email: e } });
      if (user) rows.push({ emailId, recipientId: user.id, type });
    }
  };
  await addHints(to, 'TO');
  await addHints(cc, 'CC');
  await addHints(bcc, 'BCC');
  if (rows.length) await prisma.emailRecipient.createMany({ data: rows });
}

export const getDrafts = async (req, res) => {
  try {
    const userId = req.user.id;

    const drafts = await prisma.email.findMany({
      where: { senderId: userId, isDraft: true },
      include: {
        recipients: {
          include: {
            recipient: { select: { id: true, name: true, email: true } },
          },
        },
        attachments: {
          select: { id: true, filename: true, mimeType: true, size: true },
        },
      },
      orderBy: { sentAt: 'desc' },
    });

    res.json({ drafts });
  } catch (error) {
    console.error('Get drafts error:', error);
    res.status(500).json({ error: 'Failed to get drafts' });
  }
};

export const deleteDraft = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const draft = await prisma.email.findFirst({
      where: { id, senderId: userId, isDraft: true },
    });
    if (!draft) return res.status(404).json({ error: 'Draft not found' });

    await prisma.email.delete({ where: { id } });
    res.json({ message: 'Draft deleted' });
  } catch (error) {
    console.error('Delete draft error:', error);
    res.status(500).json({ error: 'Failed to delete draft' });
  }
};

// ─── Inbox / folders ─────────────────────────────────────────────────────────

export const getInbox = async (req, res) => {
  try {
    const userId = req.user.id;

    const recipientRows = await prisma.emailRecipient.findMany({
      where: {
        recipientId: userId,
        email: {
          isDraft: false,
          deletes: { none: { userId } },
          // isArchived intentionally excluded — it's a global flag no longer used per-user
        },
      },
      include: {
        email: {
          include: {
            sender: { select: { id: true, name: true, email: true, verified: true } },
            attachments: { select: { id: true, filename: true, mimeType: true, size: true } },
            stars: { where: { userId }, select: { id: true } },
          },
        },
      },
      orderBy: { email: { sentAt: 'desc' } },
    });

    const emails = recipientRows.map((row) => ({
      ...row.email,
      sender: resolveSender(row.email),
      isRead: row.isRead,
      readAt: row.readAt,
      recipientType: row.type,
      isStarred: row.email.stars?.length > 0,
      stars: undefined,
    }));

    // Annotate emails that have a linked InboundRequest awaiting a decision
    const emailIds = emails.map((e) => e.id);
    const inboundLinks = emailIds.length > 0
      ? await prisma.inboundRequest.findMany({
          where: {
            emailId:     { in: emailIds },
            recipientId: userId,
            status:      { in: ['PAID', 'ACCEPTED', 'DECLINED'] },
          },
          select: {
            id:            true,
            emailId:       true,
            status:        true,
            inboundFee:    true,
            externalEmail: true,
            externalName:  true,
          },
        })
      : [];

    const inboundByEmailId = Object.fromEntries(inboundLinks.map((r) => [r.emailId, r]));

    const annotated = emails.map((e) => ({
      ...e,
      inboundRequest: inboundByEmailId[e.id] || null,
    }));

    res.json({ emails: annotated });
  } catch (error) {
    console.error('Get inbox error:', error);
    res.status(500).json({ error: 'Failed to get inbox' });
  }
};

export const getSentEmails = async (req, res) => {
  try {
    const userId = req.user.id;

    const emails = await prisma.email.findMany({
      where: {
        senderId: userId,
        isDraft: false,
        deletes: { none: { userId } },
      },
      include: {
        recipients: {
          include: {
            recipient: { select: { id: true, name: true, email: true, verified: true } },
          },
        },
        attachments: { select: { id: true, filename: true, mimeType: true, size: true } },
        stars: { where: { userId }, select: { id: true } },
        payToReplyInvitations: { select: { externalEmail: true } },
      },
      orderBy: { sentAt: 'desc' },
    });

    const shaped = emails.map((e) => ({
      ...e,
      isStarred: e.stars?.length > 0,
      stars: undefined,
      externalRecipients: e.payToReplyInvitations?.map((i) => i.externalEmail) || [],
      payToReplyInvitations: undefined,
    }));

    res.json({ emails: shaped });
  } catch (error) {
    console.error('Get sent emails error:', error);
    res.status(500).json({ error: 'Failed to get sent emails' });
  }
};

export const getEmailById = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    // Try as recipient first
    const recipientRow = await prisma.emailRecipient.findFirst({
      where: { emailId: id, recipientId: userId },
      include: {
        email: {
          include: {
            sender: { select: { id: true, name: true, email: true, verified: true } },
            recipients: {
              include: {
                recipient: { select: { id: true, name: true, email: true, verified: true } },
              },
            },
            attachments: { select: { id: true, filename: true, mimeType: true, size: true } },
            stars: { where: { userId }, select: { id: true } },
          },
        },
      },
    });

    if (recipientRow) {
      // Mark as read
      await prisma.emailRecipient.update({
        where: { id: recipientRow.id },
        data: { isRead: true, readAt: new Date() },
      });

      // Refresh lastEmailAt — reading an email counts as activity between contacts
      // (skip for external-origin emails where senderId is null)
      const senderId = recipientRow.email.senderId
      if (senderId) {
        await prisma.contact.updateMany({
          where: {
            OR: [
              { userId, contactId: senderId },
              { userId: senderId, contactId: userId },
            ],
          },
          data: { lastEmailAt: new Date() },
        })
      }

      const email = {
        ...recipientRow.email,
        sender: resolveSender(recipientRow.email),
        isRead: true,
        recipientType: recipientRow.type,
        isStarred: recipientRow.email.stars?.length > 0,
        stars: undefined,
      };
      return res.json({ email });
    }

    // Try as sender (for sent/draft view)
    const senderEmail = await prisma.email.findFirst({
      where: { id, senderId: userId },
      include: {
        sender: { select: { id: true, name: true, email: true, verified: true } },
        recipients: {
          include: {
            recipient: { select: { id: true, name: true, email: true, verified: true } },
          },
        },
        attachments: { select: { id: true, filename: true, mimeType: true, size: true } },
        stars: { where: { userId }, select: { id: true } },
      },
    });

    if (senderEmail) {
      const email = {
        ...senderEmail,
        isStarred: senderEmail.stars?.length > 0,
        stars: undefined,
      };
      return res.json({ email });
    }

    return res.status(404).json({ error: 'Email not found' });
  } catch (error) {
    console.error('Get email error:', error);
    res.status(500).json({ error: 'Failed to get email' });
  }
};

// ─── Per-user star ────────────────────────────────────────────────────────────

export const markAsRead = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    await prisma.emailRecipient.updateMany({
      where: { emailId: id, recipientId: userId },
      data: { isRead: true, readAt: new Date() },
    });
    res.json({ message: 'Marked as read' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark as read' });
  }
};

export const starEmail = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    // Verify user has access to this email
    const hasAccess = await prisma.email.findFirst({
      where: {
        id,
        OR: [
          { senderId: userId },
          { recipients: { some: { recipientId: userId } } },
        ],
      },
    });
    if (!hasAccess) return res.status(404).json({ error: 'Email not found' });

    const existing = await prisma.emailStar.findUnique({
      where: { emailId_userId: { emailId: id, userId } },
    });

    if (existing) {
      await prisma.emailStar.delete({
        where: { emailId_userId: { emailId: id, userId } },
      });
      return res.json({ message: 'Email unstarred', isStarred: false });
    }

    await prisma.emailStar.create({ data: { emailId: id, userId } });
    res.json({ message: 'Email starred', isStarred: true });
  } catch (error) {
    console.error('Star email error:', error);
    res.status(500).json({ error: 'Failed to star email' });
  }
};

export const getStarredEmails = async (req, res) => {
  try {
    const userId = req.user.id;

    const stars = await prisma.emailStar.findMany({
      where: { userId },
      include: {
        email: {
          include: {
            sender: { select: { id: true, name: true, email: true, verified: true } },
            recipients: {
              include: {
                recipient: { select: { id: true, name: true, email: true, verified: true } },
              },
            },
            attachments: { select: { id: true, filename: true, mimeType: true, size: true } },
            deletes: { where: { userId }, select: { id: true } },
          },
        },
      },
      orderBy: { starredAt: 'desc' },
    });

    const emails = stars
      .filter((s) => s.email.deletes?.length === 0)
      .map((s) => ({ ...s.email, sender: resolveSender(s.email), isStarred: true, deletes: undefined }));

    res.json({ emails });
  } catch (error) {
    console.error('Get starred emails error:', error);
    res.status(500).json({ error: 'Failed to get starred emails' });
  }
};

// ─── Per-user delete / bin ────────────────────────────────────────────────────

export const deleteEmail = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const hasAccess = await prisma.email.findFirst({
      where: {
        id,
        OR: [
          { senderId: userId },
          { recipients: { some: { recipientId: userId } } },
        ],
      },
    });
    if (!hasAccess) return res.status(404).json({ error: 'Email not found' });

    await prisma.emailDelete.upsert({
      where: { emailId_userId: { emailId: id, userId } },
      update: {},
      create: { emailId: id, userId },
    });

    res.json({ message: 'Email moved to bin' });
  } catch (error) {
    console.error('Delete email error:', error);
    res.status(500).json({ error: 'Failed to delete email' });
  }
};

export const getBinEmails = async (req, res) => {
  try {
    const userId = req.user.id;

    const deleted = await prisma.emailDelete.findMany({
      where: { userId },
      include: {
        email: {
          include: {
            sender: { select: { id: true, name: true, email: true, verified: true } },
            recipients: {
              include: {
                recipient: { select: { id: true, name: true, email: true, verified: true } },
              },
            },
            attachments: { select: { id: true, filename: true, mimeType: true, size: true } },
            stars: { where: { userId }, select: { id: true } },
          },
        },
      },
      orderBy: { deletedAt: 'desc' },
    });

    const emails = deleted.map((d) => ({
      ...d.email,
      sender: resolveSender(d.email),
      isStarred: d.email.stars?.length > 0,
      stars: undefined,
    }));

    res.json({ emails });
  } catch (error) {
    console.error('Get bin emails error:', error);
    res.status(500).json({ error: 'Failed to get bin emails' });
  }
};

export const restoreEmail = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const deleted = await prisma.emailDelete.findUnique({
      where: { emailId_userId: { emailId: id, userId } },
    });
    if (!deleted) return res.status(404).json({ error: 'Email not found in bin' });

    await prisma.emailDelete.delete({
      where: { emailId_userId: { emailId: id, userId } },
    });

    res.json({ message: 'Email restored from bin' });
  } catch (error) {
    console.error('Restore email error:', error);
    res.status(500).json({ error: 'Failed to restore email' });
  }
};

export const permanentlyDeleteEmail = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    // Check if the user is the sender or a recipient
    const email = await prisma.email.findFirst({
      where: {
        id,
        OR: [
          { senderId: userId },
          { recipients: { some: { recipientId: userId } } },
        ],
      },
    });

    if (!email) {
      return res.status(404).json({ error: 'Email not found or insufficient permission' });
    }

    if (email.senderId === userId) {
      // Sender permanently deletes the whole email record for everyone
      await prisma.email.delete({ where: { id } });
    } else {
      // Recipient — remove their soft-delete flag, recipient row, and star so it
      // disappears entirely from their account without affecting other users
      await prisma.$transaction([
        prisma.emailDelete.deleteMany({ where: { emailId: id, userId } }),
        prisma.emailRecipient.deleteMany({ where: { emailId: id, recipientId: userId } }),
        prisma.emailStar.deleteMany({ where: { emailId: id, userId } }),
      ]);
    }

    res.json({ message: 'Email permanently deleted' });
  } catch (error) {
    console.error('Permanently delete email error:', error);
    res.status(500).json({ error: 'Failed to permanently delete email' });
  }
};

// ─── Attachment download ──────────────────────────────────────────────────────

export const getAttachment = async (req, res) => {
  try {
    const { emailId, attachmentId } = req.params;
    const userId = req.user.id;

    // Verify access
    const hasAccess = await prisma.email.findFirst({
      where: {
        id: emailId,
        OR: [
          { senderId: userId },
          { recipients: { some: { recipientId: userId } } },
        ],
      },
    });
    if (!hasAccess) return res.status(403).json({ error: 'Access denied' });

    const attachment = await prisma.attachment.findFirst({
      where: { id: attachmentId, emailId },
    });
    if (!attachment) return res.status(404).json({ error: 'Attachment not found' });

    const buffer = Buffer.from(attachment.data, 'base64');
    res.setHeader('Content-Type', attachment.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${attachment.filename}"`);
    res.send(buffer);
  } catch (error) {
    console.error('Get attachment error:', error);
    res.status(500).json({ error: 'Failed to get attachment' });
  }
};
