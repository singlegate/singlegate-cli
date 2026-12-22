/** a commander attribute name as its flag is typed: gitInstallation → git-installation */
function kebab(attribute: string): string {
  return attribute.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** how an input is typed on the command line: --git-installation for an option, <workload> for an argument */
export function flagText(attribute: string, positional: boolean): string {
  return positional ? `<${kebab(attribute)}>` : `--${kebab(attribute)}`;
}
