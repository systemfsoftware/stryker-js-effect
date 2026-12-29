export function declared(): 'a' | 'b' {
  return 'a'
}

export const flag: boolean = true

function make(options: { capture: string }): string {
  return options.capture
}

make({ capture: 'x' })
