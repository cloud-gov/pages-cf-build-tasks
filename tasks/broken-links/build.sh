#!/usr/bin/env bash

set -e

# Node
case "$(uname -m)" in
  x86_64)
    NODE_ARCH="x64"
    ;;
  aarch64|arm64)
    NODE_ARCH="arm64"
    ;;
  *)
    echo "Unsupported architecture: $(uname -m)"
    exit 1
    ;;
esac

NODE_VERSION=v24.14.1

wget "https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz" \
  && mkdir -p /usr/local/lib/nodejs \
  && tar -xJvf "node-${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz" -C /usr/local/lib/nodejs \
  && ln -sf /usr/local/lib/nodejs/node-${NODE_VERSION}-linux-${NODE_ARCH}/bin/node /usr/bin/node \
  && ln -sf /usr/local/lib/nodejs/node-${NODE_VERSION}-linux-${NODE_ARCH}/bin/npm /usr/bin/npm \
  && rm -f "node-${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz"

# Linkinator runner dependencies
npm --prefix build-task/reporter/ ci
