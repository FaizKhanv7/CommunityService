#!/bin/sh
# Copy your Groq key, then run this. It saves the key from the clipboard into .env without showing it.
cd "$(dirname "$0")/.." || exit 1
key=$(pbpaste | tr -d '[:space:]')
case "$key" in
  gsk_*) umask 077; printf '# This file is ignored by git.\nGROQ_API_KEY=%s\n' "$key" > .env; echo "Saved. The key is in." ;;
  *) echo "The clipboard doesn't hold a Groq key. Copy the key (it starts with gsk_) and run this again."; exit 1 ;;
esac
