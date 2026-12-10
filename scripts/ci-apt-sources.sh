#!/usr/bin/env bash
# Some GitHub runners start with an empty /etc/apt/sources.list.d/ubuntu.sources
# (actions/runner-images#15501, image 20261207.23 on AWS): apt then knows no
# Ubuntu archive and no browser system package installs. Write the source back
# for the runner's own release. A runner that has one is left as it is.
# Run as root, before anything that runs apt-get update.
# Usage: ci-apt-sources.sh [apt folder] [os-release file]
set -euo pipefail

apt_dir=${1:-/etc/apt}
os_release=${2:-/etc/os-release}

# An active entry on an Ubuntu host, or on the image's own mirror list.
if grep -rqsE '^(URIs:|deb ).*(ubuntu\.com/ubuntu|mirror\+file:)' "$apt_dir/sources.list" "$apt_dir/sources.list.d"; then
  exit 0
fi

codename=$(. "$os_release" && echo "${VERSION_CODENAME:?}")
# The mirror list is what the image uses, and what the install retries switch.
uri=http://archive.ubuntu.com/ubuntu/
if [ -s "$apt_dir/apt-mirrors.txt" ]; then uri="mirror+file:$apt_dir/apt-mirrors.txt"; fi

cat >"$apt_dir/sources.list.d/ubuntu.sources" <<SOURCE
Types: deb
URIs: $uri
Suites: $codename $codename-updates $codename-security
Components: main universe
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
SOURCE
echo "::notice::This runner had no Ubuntu archive source: wrote ubuntu.sources for $codename ($uri)"
