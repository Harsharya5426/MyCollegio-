# Zoom Integration

Zoom Server-to-Server OAuth (`zoom_service.js`) supports creating mentorship session meetings for Senior Connect bookings.

## Environment Variables (Optional)
- `ZOOM_ACCOUNT_ID`
- `ZOOM_CLIENT_ID`
- `ZOOM_CLIENT_SECRET`

All Zoom OAuth token requests and meeting creations run server-side only (`zoom_meetings` table tracks created meetings).
