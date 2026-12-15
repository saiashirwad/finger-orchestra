import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

export default Alchemy.Stack(
  "fingorchestra",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const site = yield* Cloudflare.Website.StaticSite("Site", {
      name: "fingorchestra",
      command: "npm run build",
      outdir: "dist",
      domain: "fingorchestra.texoport.in",
      workersDev: { enabled: true, previewsEnabled: false },
    });
    return { urls: site.urls };
  }),
);
