import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // Monaco web workers need webpack's `self` global in the client bundle.
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.output.globalObject = "self"
    }
    return config
  },
  turbopack: {},
}

export default nextConfig
