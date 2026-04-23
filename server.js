const path = require('path');
const express = require('express');
const nodemailer = require('nodemailer');
require('dotenv').config();

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname)));

const smtpConfig = {
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: process.env.SMTP_SECURE === 'true',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
};

function validateSmtpConfig() {
  if (!smtpConfig.host || !smtpConfig.auth.user || !smtpConfig.auth.pass) {
    return 'SMTP_HOST, SMTP_USER and SMTP_PASS must be set in environment variables.';
  }
  return null;
}

const transporter = nodemailer.createTransport(smtpConfig);

app.post('/send-bulk', async (req, res) => {
  const validation = validateSmtpConfig();
  if (validation) {
    return res.status(400).json({ success: false, message: validation });
  }

  const {
    company,
    sender,
    contactEmail,
    contactPhone,
    emailSubject,
    rentMonth,
    rentYear,
    dueDate,
    lateFee,
    emailTemplate,
    tenants,
  } = req.body;

  if (!tenants || !Array.isArray(tenants) || tenants.length === 0) {
    return res.status(400).json({ success: false, message: 'Tenant list is required.' });
  }

  const fromName = process.env.FROM_NAME || sender || company || 'Bulk Rent Email';
  const fromEmail = process.env.FROM_EMAIL || contactEmail;
  const replyTo = process.env.REPLY_TO || contactEmail;

  if (!fromEmail) {
    return res.status(400).json({ success: false, message: 'FROM_EMAIL or contactEmail is required.' });
  }

  const errors = [];
  let sentCount = 0;

  function fillTemplate(tenant) {
    let tpl = emailTemplate || '';
    const vars = {
      name: tenant.Name,
      rent: Number(tenant['Rent Amount']).toLocaleString('en-IN'),
      email: tenant.Email,
      month: rentMonth,
      year: rentYear,
      dueDate,
      lateFee,
      company,
      sender,
      phone: contactPhone,
      contactEmail,
    };
    for (const [key, value] of Object.entries(vars)) {
      tpl = tpl.split(`{{${key}}}`).join(value || '');
    }
    return tpl;
  }

  function fillSubject(tenant) {
    let subject = emailSubject || '';
    const vars = {
      name: tenant.Name,
      month: rentMonth,
      year: rentYear,
    };
    for (const [key, value] of Object.entries(vars)) {
      subject = subject.split(`{{${key}}}`).join(value || '');
    }
    return subject;
  }

  try {
    for (const tenant of tenants) {
      const mailOptions = {
        from: `${fromName} <${fromEmail}>`,
        to: `${tenant.Name} <${tenant.Email}>`,
        replyTo,
        subject: fillSubject(tenant),
        text: fillTemplate(tenant),
      };
      try {
        await transporter.sendMail(mailOptions);
        sentCount += 1;
      } catch (err) {
        errors.push({ tenant: tenant.Email, message: err.message || String(err) });
      }
    }
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || String(error) });
  }

  return res.json({
    success: true,
    sent: sentCount,
    total: tenants.length,
    errors,
  });
});

app.listen(port, () => {
  console.log(`Bulk rent email server running at http://localhost:${port}`);
});
