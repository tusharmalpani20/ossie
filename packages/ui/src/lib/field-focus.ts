/** Keep the existing invalid control focus, with its label and error in view. */
export function focusFieldContext(control: HTMLElement) {
  control.focus({ preventScroll: true });
  (control.closest<HTMLElement>(".ossie-field") ?? control).scrollIntoView({ block: "center", inline: "nearest" });
}
