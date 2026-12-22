import http from "node:http";
import type { AddressInfo, Socket } from "node:net";

const UPSTREAM_PORT = 3210;
export const API_PORT = 8090;

let nextAddress = 1;

/**
 * Sits between the browser and `next start` so a test can take the server away.
 *
 * goDown() closes the port, so the browser gets real connection errors, in the
 * service worker as well as in the page. Each instance has its own port and
 * therefore its own browser origin, which keeps tests independent.
 */
export class UnreliableServer {
  /** Paths requested since the last clear, for checking what hit the network. */
  requests: string[] = [];
  /**
   * Answers with this page, like a Wi-Fi login portal. sw.js still gets
   * through, so an update starts installing and meets the portal halfway.
   */
  captivePortalHtml: string | null = null;
  /** Requests for paths containing this text are cut off. */
  breakPath: string | null = null;

  /**
   * Requests for paths containing this text reach the backend, but the
   * connection is cut before its answer gets back.
   */
  loseAnswersFor: string | null = null;

  /** Holds back answers from the API for this long. */
  apiDelayMs = 0;

  /** The backend limits sign-ins per address, so every test has its own. */
  readonly address = `10.${process.pid % 250}.${Math.floor(nextAddress / 250)}.${(nextAddress++ % 250) + 1}`;

  private server: http.Server | null = null;
  private sockets = new Set<Socket>();
  private port = 0;
  private release: { from: string; to: string } | null = null;

  get url() {
    return `http://localhost:${this.port}`;
  }

  async goUp() {
    const server = http.createServer((req, res) => this.forward(req, res));
    server.on("connection", (socket) => {
      this.sockets.add(socket);
      socket.on("close", () => this.sockets.delete(socket));
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.port, resolve);
    });
    this.port = (server.address() as AddressInfo).port;
    this.server = server;
  }

  async goDown() {
    const { server } = this;
    if (!server) return;
    this.server = null;
    const closed = new Promise((resolve) => server.close(resolve));
    this.sockets.forEach((socket) => socket.destroy());
    await closed;
  }

  /** Publishes the same app under a new build ID, as a deployment would. */
  async deploy(newBuildId: string) {
    const worker = await fetch(`http://localhost:${UPSTREAM_PORT}/sw.js`);
    const match = /"version":"([^"]+)"/.exec(await worker.text());
    if (!match) throw new Error("No version in sw.js. Run `npm run build`.");
    this.release = { from: match[1], to: newBuildId };
  }

  private forward(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = req.url ?? "/";
    this.requests.push(url);
    if (this.breakPath && url.includes(this.breakPath)) {
      req.socket.destroy();
      return;
    }
    if (this.captivePortalHtml && url !== "/sw.js") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(this.captivePortalHtml);
      return;
    }

    const isApi = url.startsWith("/api/");
    const { release } = this;
    const upstreamPath = release ? url.replace(release.to, release.from) : url;
    const upstream = http.request(
      {
        port: isApi ? API_PORT : UPSTREAM_PORT,
        path: upstreamPath,
        method: req.method,
        headers: {
          ...req.headers,
          "accept-encoding": "identity",
          "x-forwarded-for": this.address,
        },
      },
      (upstreamRes) => {
        const chunks: Buffer[] = [];
        upstreamRes.on("data", (chunk) => chunks.push(chunk));
        upstreamRes.on("end", () => {
          if (this.loseAnswersFor && url.includes(this.loseAnswersFor)) {
            req.socket.destroy();
            return;
          }
          let body = Buffer.concat(chunks);
          const type = upstreamRes.headers["content-type"] ?? "";
          if (release && /html|javascript|x-component/.test(type)) {
            body = Buffer.from(
              body.toString("utf8").replaceAll(release.from, release.to),
            );
          }
          const headers = { ...upstreamRes.headers };
          delete headers["transfer-encoding"];
          delete headers["content-length"];
          delete headers.etag;
          setTimeout(
            () => {
              if (res.destroyed) return;
              res.writeHead(upstreamRes.statusCode ?? 502, headers);
              res.end(body);
            },
            isApi ? this.apiDelayMs : 0,
          );
        });
      },
    );
    upstream.on("error", () => res.destroy());
    req.pipe(upstream);
  }
}
