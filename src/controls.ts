export function percent(value: number) {
  return Math.round(Math.max(0, Math.min(100, value * 100)));
}

export type SliderControl = {
  label: HTMLLabelElement;
  input: HTMLInputElement;
  output: HTMLOutputElement;
  set(level: number): void;
  setName(name: string): void;
};

export function slider(opts: {
  id?: string;
  name: string;
  value: number;
  onInput: (level: number) => void;
}): SliderControl {
  const label = document.createElement("label");
  if (opts.id) label.id = opts.id;
  const name = document.createTextNode(opts.name);
  const output = document.createElement("output");
  const input = document.createElement("input");
  input.type = "range";
  input.min = "0";
  input.max = "100";
  input.step = "1";
  function set(level: number) {
    const v = percent(level);
    input.value = String(v);
    output.textContent = v + "%";
    input.setAttribute("aria-valuetext", output.textContent);
    opts.onInput(v / 100);
  }
  input.addEventListener("input", () => set(input.valueAsNumber / 100));
  set(opts.value);
  label.append(name, output, input);
  return {
    label,
    input,
    output,
    set,
    setName(text) {
      name.textContent = text;
    },
  };
}
