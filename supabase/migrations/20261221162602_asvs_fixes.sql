-- T-152 (ASVS L2 self-review): pin the search_path the Supabase security advisor flagged.
alter function private.incident_due_hours(smallint) set search_path = '';
