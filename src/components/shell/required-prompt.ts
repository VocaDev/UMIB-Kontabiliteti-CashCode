import { useEffect } from "react";
import { useT } from "./i18n";

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const isField = (target: EventTarget | null): target is Field =>
  target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;

/**
 * An empty required field asks in the app's language, not in the browser's (#302). One listener for every form
 * of the frame. A custom message keeps the field invalid until it is taken away, so it goes with the next key,
 * click or change, before the form is checked again.
 */
export function useRequiredPrompt() {
  const t = useT();
  useEffect(() => {
    const asked = new Set<Field>();
    const ask = (event: Event) => {
      if (!isField(event.target) || !event.target.validity.valueMissing) return;
      event.target.setCustomValidity(t("form.required"));
      asked.add(event.target);
    };
    const clear = () => {
      for (const field of asked) field.setCustomValidity("");
      asked.clear();
    };
    const again = ["keydown", "pointerdown", "input", "change"];
    // "invalid" doesn't bubble, so the document hears it only while it goes down to the field.
    document.addEventListener("invalid", ask, true);
    again.forEach((name) => document.addEventListener(name, clear, true));
    return () => {
      clear();
      document.removeEventListener("invalid", ask, true);
      again.forEach((name) => document.removeEventListener(name, clear, true));
    };
  }, [t]);
}
