# HelpDesk Mini - Full Documentation

## Overview

HelpDesk Mini is a full-stack support ticket management system built with React, Lovable Cloud (Supabase), and Edge Functions.

## Architecture

### Frontend
- **Framework**: React 18 with TypeScript
- **Routing**: React Router v6
- **Styling**: Tailwind CSS with shadcn/ui components
- **State Management**: React Context API for auth, React Query for data fetching
- **Build Tool**: Vite

### Backend (Lovable Cloud/Supabase)
- **Database**: PostgreSQL with Row Level Security (RLS)
- **Authentication**: Supabase Auth (email/password)
- **API**: Edge Functions (Deno runtime)
- **Real-time**: Supabase Realtime (optional)

### Database Schema

```
┌─────────────────┐
│    profiles     │
├─────────────────┤
│ id (PK)         │
│ email           │
│ full_name       │
│ created_at      │
│ updated_at      │
└─────────────────┘
         │
         │
         ▼
┌─────────────────┐
│   user_roles    │
├─────────────────┤
│ id (PK)         │
│ user_id (FK)    │
│ role (enum)     │  ← user | agent | admin
│ created_at      │
└─────────────────┘
         │
         │
         ▼
┌─────────────────┐      ┌─────────────────┐
│     tickets     │      │    comments     │
├─────────────────┤      ├─────────────────┤
│ id (PK)         │◄─────│ id (PK)         │
│ title           │      │ ticket_id (FK)  │
│ description     │      │ user_id (FK)    │
│ status (enum)   │      │ content         │
│ priority (enum) │      │ created_at      │
│ created_by (FK) │      └─────────────────┘
│ assigned_to (FK)│
│ sla_deadline    │
│ sla_breached    │
│ version         │  ← Optimistic locking
│ created_at      │
│ updated_at      │
└─────────────────┘
```

## API Endpoints

All edge functions are deployed automatically and enforce:
- **Rate Limiting**: 60 requests per minute per user (429 on exceed)
- **Authentication**: JWT validation (401 on missing/invalid token)
- **RBAC**: Role-based access control (403 on insufficient permissions)
- **Error Format**: Uniform JSON error responses

### Base URL
Edge functions are accessible via Supabase Functions:
```
https://[PROJECT_ID].supabase.co/functions/v1/
```

### Authentication
All requests (except OPTIONS) require authentication header:
```
Authorization: Bearer <JWT_TOKEN>
```

---

### 1. Create Ticket

**Endpoint**: `POST /create-ticket`

**Description**: Creates a new support ticket with idempotent support.

**Headers**:
- `Authorization: Bearer <token>` (required)
- `Idempotency-Key: <unique-key>` (optional, for idempotent requests)

**Request Body**:
```json
{
  "title": "Cannot login to dashboard",
  "description": "Getting 500 error when trying to access the admin dashboard",
  "priority": "high"
}
```

**Fields**:
- `title` (string, required): Brief description, max 200 chars
- `description` (string, required): Detailed explanation, max 2000 chars
- `priority` (enum, optional): `low` | `medium` | `high` | `urgent` (default: `medium`)

**Response** (201 Created):
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "title": "Cannot login to dashboard",
  "description": "Getting 500 error when trying to access the admin dashboard",
  "status": "open",
  "priority": "high",
  "created_by": "user-uuid",
  "assigned_to": null,
  "sla_deadline": "2024-01-15T18:00:00Z",
  "sla_breached": false,
  "version": 1,
  "created_at": "2024-01-15T10:00:00Z",
  "updated_at": "2024-01-15T10:00:00Z",
  "creator": {
    "id": "user-uuid",
    "email": "user@example.com",
    "full_name": "John Doe"
  }
}
```

**Error Responses**:
```json
// 400 - Validation Error
{
  "error": {
    "code": "VALIDATION_ERROR",
    "field": "title",
    "message": "Title and description are required"
  }
}

// 401 - Unauthorized
{
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Authentication required"
  }
}

// 429 - Rate Limit Exceeded
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Too many requests. Please try again later."
  }
}
```

**Idempotency**:
If you provide an `Idempotency-Key` header, making the same request multiple times will return the cached response instead of creating duplicate tickets.

**SLA Calculation**:
- Urgent: 4 hours
- High: 8 hours  
- Medium: 24 hours
- Low: 48 hours

---

### 2. List Tickets

**Endpoint**: `GET /tickets?limit=10&offset=0&search=login`

**Description**: Retrieves tickets with pagination and search.

**Note**: Use Supabase client directly in frontend:
```typescript
const { data, error } = await supabase
  .from('tickets')
  .select('*, creator:profiles!tickets_created_by_fkey(*)')
  .order('created_at', { ascending: false })
  .range(0, 9); // limit 10, offset 0
```

**Query Parameters**:
- `limit` (number, optional): Items per page (default: 10, max: 100)
- `offset` (number, optional): Skip N items (default: 0)
- `search` (string, optional): Search in title and description

**Response** (200 OK):
```json
[
  {
    "id": "ticket-uuid",
    "title": "Cannot login to dashboard",
    "status": "in_progress",
    "priority": "high",
    "sla_breached": false,
    "created_at": "2024-01-15T10:00:00Z",
    "creator": {
      "email": "user@example.com",
      "full_name": "John Doe"
    }
  }
]
```

---

### 3. Get Ticket Details

**Endpoint**: `GET /tickets/:id`

**Description**: Retrieves full ticket details.

**Note**: Use Supabase client:
```typescript
const { data, error } = await supabase
  .from('tickets')
  .select('*, creator:profiles!tickets_created_by_fkey(*), assignee:profiles!tickets_assigned_to_fkey(*)')
  .eq('id', ticketId)
  .single();
```

**Response** (200 OK):
```json
{
  "id": "ticket-uuid",
  "title": "Cannot login to dashboard",
  "description": "Getting 500 error...",
  "status": "in_progress",
  "priority": "high",
  "created_by": "user-uuid",
  "assigned_to": "agent-uuid",
  "sla_deadline": "2024-01-15T18:00:00Z",
  "sla_breached": false,
  "version": 2,
  "created_at": "2024-01-15T10:00:00Z",
  "updated_at": "2024-01-15T11:30:00Z",
  "creator": {
    "id": "user-uuid",
    "email": "user@example.com",
    "full_name": "John Doe"
  },
  "assignee": {
    "id": "agent-uuid",
    "email": "agent@example.com",
    "full_name": "Jane Smith"
  }
}
```

---

### 4. Update Ticket

**Endpoint**: `PATCH /update-ticket/:id`

**Description**: Updates ticket status/priority/assignment (agents & admins only). Implements optimistic locking to prevent conflicting updates.

**Permissions**: Requires `agent` or `admin` role

**Request Body**:
```json
{
  "status": "in_progress",
  "priority": "urgent",
  "assigned_to": "agent-uuid",
  "version": 2
}
```

**Fields**:
- `status` (enum, optional): `open` | `in_progress` | `resolved` | `closed`
- `priority` (enum, optional): `low` | `medium` | `high` | `urgent`
- `assigned_to` (uuid, optional): Agent's user ID
- `version` (number, required): Current version number for optimistic locking

**Response** (200 OK):
```json
{
  "id": "ticket-uuid",
  "status": "in_progress",
  "priority": "urgent",
  "version": 3,
  ...
}
```

**Error Responses**:
```json
// 403 - Forbidden
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Insufficient permissions"
  }
}

// 409 - Conflict (Stale Update)
{
  "error": {
    "code": "CONFLICT",
    "message": "Ticket was modified by another user. Please refresh and try again."
  }
}
```

**Optimistic Locking**:
The `version` field prevents race conditions. When you update a ticket, you must provide the current version. If another user has modified the ticket in the meantime, you'll receive a 409 error and need to refresh.

---

### 5. Add Comment

**Endpoint**: `POST /add-comment/:id/comments`

**Description**: Adds a comment to a ticket.

**Request Body**:
```json
{
  "content": "I've assigned this to our senior developer."
}
```

**Fields**:
- `content` (string, required): Comment text, max 1000 chars

**Response** (201 Created):
```json
{
  "id": "comment-uuid",
  "ticket_id": "ticket-uuid",
  "user_id": "user-uuid",
  "content": "I've assigned this to our senior developer.",
  "created_at": "2024-01-15T11:45:00Z",
  "user": {
    "id": "user-uuid",
    "email": "agent@example.com",
    "full_name": "Jane Smith"
  }
}
```

---

## Role-Based Access Control (RBAC)

### Roles

1. **User** (default)
   - Create tickets
   - View own tickets
   - Comment on own tickets

2. **Agent**
   - All user permissions
   - View all tickets
   - Update ticket status/priority/assignment
   - Comment on any ticket

3. **Admin**
   - All agent permissions
   - Manage user roles
   - Delete tickets

### Implementation

Roles are stored in the `user_roles` table (separate from user profiles for security). The system uses PostgreSQL security definer functions to check roles without recursive RLS issues.

```sql
-- Check if user has specific role
SELECT public.has_role(auth.uid(), 'admin');

-- Check if user has any of multiple roles
SELECT public.has_any_role(auth.uid(), ARRAY['agent', 'admin']::app_role[]);
```

---

## Test Credentials

**IMPORTANT**: You need to sign up with these emails first, then an admin can assign roles.

### Default Test Users

| Email | Password | Role | Description |
|-------|----------|------|-------------|
| admin@test.com | test123 | admin | Full access, role management |
| agent@test.com | test123 | agent | Ticket management, updates |
| user@test.com | test123 | user | Create and view own tickets |

### Creating Test Users

1. Navigate to `/auth`
2. Click "Sign Up" tab
3. Enter email, password, and full name
4. Sign in with the credentials
5. An admin needs to manually assign agent/admin roles via backend

---

## Rate Limiting

All API endpoints enforce rate limiting:
- **Limit**: 60 requests per minute per user
- **Window**: Rolling 60-second window
- **Response**: 429 Too Many Requests when exceeded
- **Storage**: In-memory (resets on function restart)

**Example Rate Limit Error**:
```json
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Too many requests. Please try again later."
  }
}
```

---

## SLA Management

### SLA Deadlines

Tickets are automatically assigned SLA deadlines based on priority:

| Priority | Deadline |
|----------|----------|
| Urgent | 4 hours |
| High | 8 hours |
| Medium | 24 hours |
| Low | 48 hours |

### SLA Breach Detection

The system includes a function to check and mark breached tickets:

```sql
SELECT public.check_sla_breach();
```

This can be run periodically (e.g., via cron) to update the `sla_breached` flag for open tickets past their deadline.

**Visual Indicators**:
- Breached tickets show ⚠️ alert icon
- Red text for "Breached" status
- Highlighted in ticket list

---

## Error Response Format

All errors follow a uniform structure:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "field": "field_name",
    "message": "Human-readable error message"
  }
}
```

### Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| UNAUTHORIZED | 401 | Missing or invalid authentication |
| FORBIDDEN | 403 | Insufficient permissions |
| VALIDATION_ERROR | 400 | Invalid request data |
| NOT_FOUND | 404 | Resource not found |
| CONFLICT | 409 | Optimistic locking conflict |
| RATE_LIMIT_EXCEEDED | 429 | Too many requests |
| DATABASE_ERROR | 500 | Database operation failed |
| INTERNAL_ERROR | 500 | Unexpected server error |

---

## Frontend Routes

| Route | Component | Auth Required | Description |
|-------|-----------|---------------|-------------|
| `/` | Index | No | Redirects to /auth or /tickets |
| `/auth` | Auth | No | Login/signup page |
| `/tickets` | Tickets | Yes | Ticket list with pagination/search |
| `/tickets/new` | NewTicket | Yes | Create new ticket form |
| `/tickets/:id` | TicketDetails | Yes | View ticket and comments |

---

## Development Setup

### Prerequisites
- Node.js 18+
- npm/yarn/bun

### Installation
```bash
npm install
```

### Run Development Server
```bash
npm run dev
```

### Build for Production
```bash
npm run build
```

---

## Security Features

1. **Row Level Security (RLS)**: All database tables enforce RLS policies
2. **JWT Authentication**: All API requests require valid JWT tokens
3. **Role-Based Access**: Separate roles table prevents privilege escalation
4. **Optimistic Locking**: Version field prevents conflicting updates
5. **Rate Limiting**: Prevents API abuse
6. **Input Validation**: All inputs validated on client and server
7. **CORS Protection**: Configured for specific origins
8. **SQL Injection Prevention**: Uses parameterized queries

---

## Example API Requests

### Create Ticket (with curl)
```bash
curl -X POST https://[PROJECT_ID].supabase.co/functions/v1/create-ticket \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: unique-request-id" \
  -d '{
    "title": "Bug in payment flow",
    "description": "Users cannot complete checkout",
    "priority": "urgent"
  }'
```

### Update Ticket
```bash
curl -X POST https://[PROJECT_ID].supabase.co/functions/v1/update-ticket/TICKET_ID \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "in_progress",
    "version": 1
  }'
```

### Add Comment
```bash
curl -X POST https://[PROJECT_ID].supabase.co/functions/v1/add-comment/TICKET_ID/comments \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "content": "Working on this now"
  }'
```

---

## Tech Stack Summary

- **Frontend**: React 18, TypeScript, Tailwind CSS, shadcn/ui
- **Backend**: Supabase (PostgreSQL, Auth, Edge Functions)
- **Build**: Vite
- **Routing**: React Router v6
- **State**: React Context + React Query
- **Runtime**: Deno (Edge Functions)
- **Deployment**: Lovable Cloud (auto-deploy)

---

## Notes

- Email confirmation is **disabled** for development (auto-confirm enabled)
- All edge functions deploy automatically on code push
- Rate limit store is in-memory and resets on function restart
- Idempotency cache is also in-memory (consider Redis for production)
- SLA breach checking requires periodic job (not auto-implemented)
- Test credentials must be manually created via signup flow first

---

## Support

For issues or questions, create a ticket in the application! 🎫
