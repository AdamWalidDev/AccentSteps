# Recover the AccentSteps beta administrator

Only the Render service owner or a trusted operator with permission to manage
its secrets should perform this procedure. The recovery setting can change
the password of the existing admin identified by `Beta__AdminEmail`.
It cannot promote a tester. No database access changes are needed.

1. Deploy the reviewed version containing this change. Check that
   `Beta__AdminEmail` matches the original admin sign-in address.
2. On your own computer with .NET 10, run this from the same repository version
   in a private terminal. Use a password manager to save a new unique password
   (16–256 characters with uppercase and lowercase English letters, a digit
   and a symbol). Type the email and enter the password twice when prompted.

   ```sh
   dotnet run --project apps/api/src/AccentSteps.Api --no-launch-profile -- prepare-admin-recovery
   ```

3. Copy only the final line (timestamp, email and salted Identity hash) into
   a temporary Render environment variable named `Beta__AdminRecovery` on
   the beta web service. Treat this value as a secret. Do not share it in
   chat, logs, screenshots or Git. Leave `Beta__AdminPasswordHash` unchanged.
4. Save and deploy within one hour. Look for “Admin recovery completed” in
   the service logs. Remove the temporary variable and redeploy. Verify
   sign-in with the new password and check that the invitation panel appears.
   If a deployment fails after the database commit, the password has still
   changed. A rollback does not undo that change.
5. For an expired or rejected request, remove the setting, check the clock
   and address, then generate a fresh request. Avoid repeated login attempts.

The database transaction clears the failed attempts and lockout, rotates
the security stamp and stores a receipt in Identity's user token table.
Existing cookies are rejected at their next security stamp validation.
The receipt prevents replay even after another reset. Never delete receipts.
The service does not expose a public reset route.

## Integration test

With .NET 10, Node 22+, OpenSSL and Docker installed, run

```sh
(cd apps/api/src/AccentSteps.Api && dotnet tool restore)
docker pull postgres:17-alpine
dotnet build apps/api/src/AccentSteps.Api -c Release
node --test apps/api/tests/adminRecovery.test.mjs
```
