# Integration Readiness Checklist

Jessy owns discovery and technical assessment. Charles coordinates client access and confirms business workflows.

## M-Pesa Daraja

- [ ] Confirm the client's authorised business entity and payment use case.
- [ ] Confirm the applicable Daraja product/API and account eligibility.
- [ ] Obtain sandbox access and credentials through the authorised client account.
- [ ] Define STK Push or other agreed payment initiation flow.
- [ ] Define callback URL, authentication/validation and allowed network/security controls.
- [ ] Design idempotency to prevent duplicate payment records.
- [ ] Define reconciliation and exception handling.
- [ ] Test success, failure, timeout, duplicate callback and amount/reference mismatch.
- [ ] Keep manual payment recording available until integration is verified.

## Email provider

- [ ] Confirm preferred sending mailbox/domain and authorised sender.
- [ ] Select SMTP or transactional email service.
- [ ] Obtain credentials via a secure channel.
- [ ] Configure SPF/DKIM/DMARC as applicable with domain administrator.
- [ ] Define templates for quotation sharing, payment receipt and renewal reminder.
- [ ] Test delivery, bounce/error handling and notification logs.

## Insurer APIs

For each insurer, record:
- Insurer name and business contact.
- API documentation URL/version and owner.
- Available sandbox and access approval.
- Authentication method and credential owner.
- Supported operations (quote, policy lookup, document download, etc.).
- Required fields, response schema, errors, rate limits and callback model.
- Test cases and production approval requirements.
- Feasibility outcome: integrate in MVP / later / unavailable.

Do not assume a quotation API exists or that API access includes policy issuance. Manual quote capture remains the MVP fallback.

## Security rules

- Never commit secrets, tokens, passwords or private keys.
- Use server-side functions for privileged API calls.
- Separate sandbox and production credentials.
- Verify callback authenticity and payloads.
- Redact sensitive values from logs.
- Limit retries and make operations idempotent.
- Document credential rotation and revocation.
