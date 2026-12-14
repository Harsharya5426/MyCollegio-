# Brevo Transactional Email Integration

MyCollegio uses **Brevo** (`https://api.brevo.com/v3/smtp/email`) for registration, resend OTP, and password-reset verification emails (`src/services/otp_delivery_service.js`).

## Required Environment Variables
| Variable | Required? | Default | Purpose |
| --- | --- | --- | --- |
| `BREVO_API_KEY` *(or `EMAIL_API_KEY`)* | **Yes** | `""` | Sent server-side in `api-key` HTTP header |
| `EMAIL_FROM_ADDRESS` | **Yes** | `""` | Verified Brevo sender email address |
| `EMAIL_FROM_NAME` | Optional | `MyCollegio` | Sender display name |
| `EMAIL_PROVIDER` | Optional | `brevo` if key set, else `mock` | Set `brevo` for live staging/production |

## Error Handling & Safety
- `10s` request timeout (`AbortSignal.timeout(10000)`).
- Mock delivery is explicitly blocked in `NODE_ENV=production`.
- Failed Brevo API calls return `{ status: 'failed', errorCode, error }` and record `email_delivery_status = 'failed'` in `pending_registrations` / `registration_otp_challenges`—never faking delivery success.
