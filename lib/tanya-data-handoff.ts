/**
 * Passes a question from Gaung AI to the Tanya Data page. It travels through sessionStorage
 * rather than the URL, so the question never ends up in server logs or browser history.
 */
const KEY = "gaung:tanya-data-question";
export const TANYA_DATA_EVENT = "gaung:tanya-data-question";

export function askTanyaData(question: string, navigate: (path: string) => void): void {
  try {
    sessionStorage.setItem(KEY, question);
  } catch {
    // Storage blocked: the page still opens, the user types the question again.
  }
  navigate("/tanya-data");
  // Covers the case where Tanya Data is already open and will not remount.
  window.dispatchEvent(new Event(TANYA_DATA_EVENT));
}

/** Returns the pending question once, then forgets it. */
export function takeTanyaDataQuestion(): string | null {
  try {
    const question = sessionStorage.getItem(KEY);
    if (question) sessionStorage.removeItem(KEY);
    return question;
  } catch {
    return null;
  }
}
