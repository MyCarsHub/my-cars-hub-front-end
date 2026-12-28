/** The letter that stands for a company or a person who has no picture. */
export function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase();
}
