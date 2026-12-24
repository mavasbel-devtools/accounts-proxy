// gzip request bodies for the measured 2.42.0 Antigravity turn request (capture turn request carries
// content-encoding: gzip), over the runtime's node:zlib.
import { gzipSync } from "node:zlib";
import { ContentEncoderPort } from "@accounts-proxy/core/ports/outbound/transport.ts";

export class GzipContentEncoder extends ContentEncoderPort {
  readonly encoding = "gzip";

  encode(body: string): Uint8Array {
    return new Uint8Array(gzipSync(Buffer.from(body, "utf8")));
  }
}
