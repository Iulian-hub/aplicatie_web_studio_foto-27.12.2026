# Studio Gallery

I want to build a professional private client photo/video gallery web app for my Foto-Video Studio.

IMPORTANT:

This is NOT a general-purpose Google Photos clone.

It is a photographer/videographer client gallery platform inspired by the clean, modern photo-grid experience of Google Photos.

The primary purpose is:

1. I, as the studio owner/admin, upload and organize photos and videos for clients.

2. Clients receive a private link and can view only their own albums.

3. Clients should have a simple, elegant gallery experience with no unnecessary Google Photos features.

TECH STACK:

- React + TypeScript

- Tailwind CSS

- Modern responsive UI

- Supabase for authentication, PostgreSQL database, and storage

- Use secure Row Level Security policies

- Structure the code cleanly so it can be extended later

- Do not use fake backend functionality where real Supabase functionality is required

USER ROLES:

ADMIN / STUDIO OWNER:

The studio owner manages all clients, events, albums, photos and videos.

CLIENT:

A client can only access albums explicitly assigned to that client.

CLIENT EXPERIENCE:

Clients should NOT see an admin dashboard or any other client's content.

CORE DATA STRUCTURE:

Studio

  └── Clients

       └── Events

            └── Albums

                 └── Photos / Videos

Each client should have:

- id

- name

- email

- optional phone number

- created_at

Each event should have:

- id

- client_id

- title

- description

- event_date

- cover_image

- created_at

Examples:

- Andrei & Maria Wedding

- David Baptism

- Family Session

- Birthday Party

Each event can contain multiple albums.

Each album should have:

- id

- event_id

- title

- description

- cover_image

- sort_order

- allow_downloads

- password_protected

- created_at

Examples:

- Ceremony

- Portraits

- Reception

- Party

- Behind the Scenes

- Video

MEDIA:

Each album can contain:

- photos

- videos

Each media item should contain:

- id

- album_id

- type: photo or video

- original_file_path

- preview_file_path

- thumbnail_file_path

- filename

- width

- height

- duration for videos when applicable

- sort_order

- created_at

ADMIN DASHBOARD:

Create a clean professional admin dashboard.

Admin navigation:

Dashboard

Clients

Events

Albums

Upload

Settings

Dashboard should show:

- total clients

- total events

- total albums

- total media files

- recently created events

- recently uploaded media

CLIENT MANAGEMENT:

Admin can:

- create client

- edit client

- delete client

- view client

- see all events belonging to that client

EVENT MANAGEMENT:

Admin can:

- create event

- edit event

- delete event

- select the client

- set event date

- upload/select cover image

- create albums inside the event

ALBUM MANAGEMENT:

Admin can:

- create album

- rename album

- delete album

- change album cover

- reorder albums

- enable/disable downloads

- optionally protect an album with a password

- generate/copy a private client gallery link

MEDIA UPLOAD:

Create a professional drag-and-drop upload interface.

Admin should be able to:

- drag and drop multiple photos

- upload multiple videos

- see upload progress

- cancel uploads

- see successful/failed uploads

- continue working while uploads are processing

- organize uploaded files into the selected album

Design this so it can eventually handle large photography jobs with hundreds or thousands of files.

Do NOT load full-resolution originals into the gallery grid.

Generate/use thumbnails and optimized preview images for browsing while keeping the original files available for download.

CLIENT GALLERY:

The client should have a very simple interface.

When opening their private gallery link, they should see:

Studio logo/name

Client/event title

Event date

Album cards

Example:

FOTO-VIDEO STUDIO

ANDREI & MARIA

Wedding • 2026

[ Ceremony ]

[ Portraits ]

[ Reception ]

[ Party ]

[ Video ]

The client can click an album to open it.

ALBUM VIEW:

Use a modern responsive photo grid similar in spirit to Google Photos, but DO NOT copy Google's branding or exact interface.

Features:

- responsive grid

- lazy loading

- thumbnails

- smooth transitions

- fullscreen photo viewer

- next/previous navigation

- keyboard navigation on desktop

- swipe navigation on mobile

- video playback

- favorite button

- download button when downloads are enabled

- close button

- photo counter

The gallery must work extremely well on phones because many clients will view their photos on mobile.

FULLSCREEN VIEWER:

When a client clicks a photo:

- open a fullscreen/lightbox viewer

- dark background

- large image

- previous/next controls

- close button

- favorite button

- download button

- filename or basic information where appropriate

For videos:

- use a proper HTML5 video player

- allow fullscreen

- show a thumbnail before playback

FAVORITES:

Clients should be able to favorite photos.

Store favorites in Supabase.

Admin should eventually be able to see which photos a client has favorited.

SECURITY:

This is extremely important.

A client must NEVER be able to access another client's:

- albums

- photos

- videos

- events

- metadata

Use Supabase Row Level Security properly.

Do not rely only on frontend checks.

Admin-only operations must be protected server-side.

Private album links must not expose database credentials, storage credentials, or unrestricted storage access.

Do not put Supabase service-role keys in frontend code.

STORAGE:

Use Supabase Storage.

Organize files logically, for example:

media/

  client-id/

    event-id/

      album-id/

        originals/

        previews/

        thumbnails/

Keep original files separate from optimized gallery files.

DESIGN:

The design should feel like a premium photography studio.

Style:

- minimalist

- elegant

- modern

- lots of whitespace

- large photography

- subtle animations

- clean typography

- dark/light elements where appropriate

- no unnecessary dashboard clutter

The photos themselves should be the visual focus.

Do not make the application look like a generic SaaS dashboard.

CLIENT UI should be especially minimal.

ADMIN UI can be more functional.

RESPONSIVE DESIGN:

Desktop:

- large photo grids

- sidebar/admin navigation

Tablet:

- adaptive grid

Mobile:

- bottom navigation or compact navigation

- large touch targets

- swipe-friendly gallery

- fullscreen photos

- mobile-friendly uploads for admin

BRANDING:

For now use the placeholder studio name:

"FOTO-VIDEO STUDIO"

Create a simple text-based logo/wordmark placeholder that I can replace later.

Do not use Google Photos logos, Google branding, or copyrighted Google assets.

ROUTES:

Create the following basic routes:

/login

/admin

/admin/clients

/admin/clients/:id

/admin/events/:id

/admin/albums/:id

/admin/upload

/client/:clientSlug

/client/:clientSlug/event/:eventSlug

/client/:clientSlug/event/:eventSlug/album/:albumSlug

Private client routes must only show the content belonging to that client.

IMPORTANT IMPLEMENTATION RULES:

Do not create unnecessary features such as:

- AI face recognition

- AI photo search

- memories

- automatic people grouping

- location recognition

- social media feed

- public social profiles

- Google Photos integration

Those may be considered later.

Focus on making the core client-gallery experience excellent.

FIRST BUILD:

Before implementing advanced features, create the working foundation:

1. Authentication

2. Supabase database structure

3. Admin dashboard

4. Client management

5. Event management

6. Album management

7. Real Supabase Storage integration

8. Photo upload

9. Client gallery

10. Album photo grid

11. Fullscreen photo viewer

12. Secure client access

Use real Supabase data instead of mock data wherever possible.

Before writing extensive code, analyze the architecture and make sure the database relationships and Row Level Security model are correct.

Create the application in a way that allows me to add features later without rebuilding the entire project.

Start by building the foundation and the main UI. Do not attempt to add AI features or payments.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://foto-flow-private.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/5862c233-65af-4a30-aae1-6daab1914cd4).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
