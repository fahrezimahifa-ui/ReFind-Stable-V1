#!/bin/sh
set -eu

for sub in \
  framework/views \
  framework/cache/data \
  framework/sessions \
  logs \
  uploads \
  operations/staging \
  operations/manifests \
  app/private/refind/thumbs \
  app/private/refind/items \
  app/private/refind/evidence \
  app/private/refind/claims \
  app/private/refind/avatars \
  auth
do
  mkdir -p "/tmp/refind-storage/$sub"
done
chmod -R 700 /tmp/refind-storage

exec frankenphp run --config /etc/caddy/Caddyfile
