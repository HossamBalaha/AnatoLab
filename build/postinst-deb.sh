#!/bin/bash
# postinst-deb.sh — the .deb package's post-install script (referenced by
# electron-builder.yml -> deb.afterInstall; electron-builder runs it
# through fpm as the package's postinst).
#
# The .deb would otherwise register the anatolab:// protocol at RUNTIME
# only (the Electron app calls setAsDefaultProtocolClient per launch),
# which leaves no desktop-entry association for file managers, browsers
# and xdg-open until the app has run once — and some environments ignore
# a runtime registration entirely. The postinst installs the REAL
# association now: a freedesktop.org desktop file + xdg-mime +
# update-desktop-database, so a fresh install answers anatolab:// links
# from the very first click.
set -e

# The desktop file electron-builder installs for the app (slug of the
# product name; the paranoid guard also covers the executable-name
# spelling older builders used).
DESKTOP_FILE=""
for candidate in "/usr/share/applications/anatolab.desktop" "/usr/share/applications/AnatoLab.desktop"; do
  if [ -f "$candidate" ]; then
    DESKTOP_FILE="$candidate"
    break
  fi
done
# The deep-link handler desktop file this script owns.
LINK_FILE="/usr/share/applications/anatolab-url-handler.desktop"

# Only proceed when the app's desktop file exists (paranoid guard — the
# desktop file name is stable across releases).
if [ -n "$DESKTOP_FILE" ]; then
  # Extract the Exec line the builder wrote, then reuse it for the URL
  # handler entry so launcher flags stay consistent.
  EXEC_LINE=$(grep -m1 '^Exec=' "$DESKTOP_FILE" | sed 's/^Exec=//')
  if [ -n "$EXEC_LINE" ]; then
    cat > "$LINK_FILE" <<DESKTOP
[Desktop Entry]
Type=Application
Name=AnatoLab
Comment=Open anatolab:// links in AnatoLab
Exec=$EXEC_LINE %u
Terminal=false
NoDisplay=true
MimeType=x-scheme-handler/anatolab;
Categories=Education;
DESKTOP
    chmod 644 "$LINK_FILE"
  fi
fi

# Register the scheme handler for every logged-in user session.
if command -v xdg-mime >/dev/null 2>&1; then
  xdg-mime default anatolab-url-handler.desktop x-scheme-handler/anatolab || true
fi

# Refresh the desktop database so the new association is visible at once.
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database /usr/share/applications || true
fi

exit 0
