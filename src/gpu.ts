import type tgpu from "typegpu";

export type Root = Awaited<ReturnType<typeof tgpu.init>>;
