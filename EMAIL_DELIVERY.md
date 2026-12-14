# Email delivery

The application sends account-verification and sign-in second-factor codes through a server-side email gateway.

Supported providers:
- Resend: RESEND_API_KEY
- Postmark: POSTMARK_SERVER_TOKEN
- SendGrid: SENDGRID_API_KEY
- Gmail SMTP: GMAIL_SMTP_USER and GMAIL_SMTP_APP_PASSWORD

Set EMAIL_PROVIDER_ORDER to a comma-separated failover order and configure at least one provider credential. For API providers, set EMAIL_FROM to a verified sender identity. Gmail SMTP uses the authenticated Gmail account as the sender when EMAIL_FROM is unset; if set, EMAIL_FROM must be an address Gmail allows that account to send as. Gmail is first in the example order below; later configured providers are tried if delivery fails.

For Gmail, enable 2-Step Verification and create a Google App Password. Use the app password, not the normal account password. Spaces in the app password are accepted and removed before authentication.

```dotenv
EMAIL_PROVIDER_ORDER="gmail,resend,postmark,sendgrid"
GMAIL_SMTP_USER="your-address@gmail.com"
GMAIL_SMTP_APP_PASSWORD="abcd efgh ijkl mnop"
EMAIL_FROM=""
```

The Gmail transport connects to `smtp.gmail.com` on port 465 with implicit TLS and bounded connection, greeting and socket timeouts. Configure API-provider credentials and a verified `EMAIL_FROM` only if you want those providers available for failover. Delivery errors are logged without recipient addresses, message content, codes or credentials.
