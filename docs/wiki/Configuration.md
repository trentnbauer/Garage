# Configuration

Copy .env.example to .env. Compose uses GARAGE_IMAGE_TAG, GARAGE_BIND_ADDRESS and GARAGE_HOST_PORT for deployment. Garage listens on port 3000 inside the container. TZ controls the container timezone.

Optional settings are listed in .env.example, matching server/env.js. Uncomment only those you intend to control through the environment. An empty variable still overrides the stored value and locks its Admin settings field. Restart with docker compose up -d after changes.

Use Admin settings for sign-in, OAuth/OIDC, AI providers, SMTP and Cloudflare. Admin settings → Export .env can export application settings; merge them into your deployment file rather than replacing it blindly. Keep PORT=3000 for this Compose configuration. Protect .env and database backups because they may contain credentials. Never commit real secrets.

Passkeys require HTTPS or localhost. OAuth requires the redirect URI displayed by Garage and provider credentials. Cloudflare Access with a blank allowlist can expose the application publicly; review access policy before enabling a tunnel. Once the tunnel runs with an allowlist, people an admin adds in People & roles with an email are added to it, a changed email is swapped, and removing someone takes them off; entries like @family.com already cover their domain and are never removed. When ACCESS_EMAILS is set, the list comes from the environment only.

## AI help

When AI help is on, Ask AI on a task first sends only the car (make, model, engine, odometer) and the task (description, updates and parts), plus the two workshop manual pages that best match the question. If the AI needs more, it asks Garage for it before answering: the car's specs, the service history, the owner's notes, or a search of the workshop manual. It can only ask for what the switches under Admin settings → AI help allow; "What gets sent" in the panel shows everything it was given. Answers appear as they're written.

**Small and local models.** Ollama is sent a context size (8,192 tokens by default, `AI_CONTEXT`); without it Ollama reads only 2–4k tokens and silently drops the start of a request. Local and OpenAI-compatible models also run at a low temperature. Small-model mode (`AI_SMALL_MODEL`: `auto`, `on` or `off`; auto means on for Ollama) sends shorter manual pages, adds the specs or history a question plainly needs instead of waiting for the AI to ask, and reads specs from a manual one group at a time. Models that support tools ask for data with a tool call; others reply with `FETCH:` lines. Ask AI chats are saved to the task's notes and summarised by the server after an hour without new questions.

Uploading a workshop manual while AI help is on also reads its spec pages and fills blank specs. Values AI filled are marked with a sparkle on the Specs tab until you change them; click one to open the manual page it came from (PDF manuals). AI uses your existing row names, so it fills their blanks instead of adding duplicates, and never changes what you typed. It skips values that don't look right: placeholders such as "unknown" or "N/A", amounts with no unit ("5.0"), a fluid kind given as its type ("Oil" instead of "15W-40"), and any number that isn't in the manual pages it read. The message after filling says how many it skipped.
