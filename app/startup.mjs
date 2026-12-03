export function startLaunch() {
  const root = document.documentElement;
  const startup = document.getElementById("startup");
  const shell = document.querySelector(".shell");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const fresh = sessionStorage.getItem("portside-launch") === null;
  sessionStorage.setItem("portside-launch", "seen");

  if (fresh && !motion.matches) {
    shell.inert = true;
    startup.hidden = false;
    const [reveal] = startup.getAnimations();
    const finish = () => {
      startup.hidden = true;
      shell.inert = false;
      motion.removeEventListener("change", finish);
    };
    if (reveal) {
      motion.addEventListener("change", finish, { once: true });
      void reveal.finished.then(finish, finish);
    } else {
      finish();
    }
  }
  root.classList.remove("launch-pending");
}
