import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/anton/latin-400.css";
import "./style.css";
import { current } from "./Policy";

const root = createRoot(document.getElementById("root")!);
const page = current ? import("./Info") : import("./main");
page.then(({ default: Page }) => root.render(<Page />)).catch(() => {
  root.render(<p role="alert">CutFlint could not load. <button type="button" onClick={() => location.reload()}>Reload</button></p>);
});
