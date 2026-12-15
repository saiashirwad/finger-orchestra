import { buttonById, byId, selectById } from "./dom.ts";

const deviceKey = "fingorchestra.midi.input";
const legacyDeviceKey = "silkwood.midi.input";
export function connectMidi(
  unlock: () => void,
  receive: (data: Uint8Array) => void,
  release: () => void,
) {
  const button = buttonById("midi");
  const menu = selectById("ports");
  const info = byId("midiInfo");
  let access: MIDIAccess | undefined;
  let input: MIDIInput | undefined;
  let preferred: string | null = null;
  try {
    preferred =
      window.localStorage.getItem(deviceKey) ?? window.localStorage.getItem(legacyDeviceKey);
  } catch {
    // Storage may be blocked even when MIDI access is allowed.
  }
  function message(event: MIDIMessageEvent) {
    if (event.data) receive(event.data);
  }
  function use(next?: MIDIInput) {
    if (input === next) return;
    input?.removeEventListener("midimessage", message);
    release();
    input = next;
    input?.addEventListener("midimessage", message);
  }
  function refresh() {
    const devices = Array.from(access?.inputs.values() ?? []).filter(
      (port) => port.state === "connected",
    );
    menu.replaceChildren(...devices.map((port) => new Option(port.name || "Keyboard", port.id)));
    const selected =
      devices.find((port) => port.id === preferred) ??
      devices.find((port) => port.id === input?.id) ??
      devices[0];
    use(selected);
    if (selected) menu.value = selected.id;
    menu.hidden = !selected;
    info.textContent = selected ? "" : "Waiting for device";
    button.setAttribute("aria-pressed", "true");
    button.textContent = "MIDI on";
    button.title = "Disconnect MIDI";
  }
  menu.addEventListener("change", () => {
    preferred = menu.value;
    try {
      window.localStorage.setItem(deviceKey, preferred);
    } catch {
      // The selection still applies for this session.
    }
    use(access?.inputs.get(preferred));
    menu.blur();
  });
  async function toggle(automatic = false) {
    if (access) {
      access.removeEventListener("statechange", refresh);
      access = undefined;
      use();
      menu.hidden = true;
      info.textContent = "";
      button.textContent = "Connect MIDI";
      button.title = "Enable MIDI keyboard input";
      button.setAttribute("aria-pressed", "false");
      return;
    }
    button.disabled = true;
    try {
      if (!automatic) unlock();
      access = await navigator.requestMIDIAccess();
      access.addEventListener("statechange", refresh);
      refresh();
    } catch (error) {
      if (automatic) return;
      info.textContent =
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "Permission denied"
          : "Could not connect";
    } finally {
      button.disabled = false;
    }
  }
  if (!navigator.requestMIDIAccess) {
    button.disabled = true;
    button.textContent = "MIDI unavailable";
    button.title = "Use a Web MIDI browser on localhost or HTTPS";
    return;
  }
  button.addEventListener("click", () => void toggle());
  void toggle(true);
}
