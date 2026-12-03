"use strict";

const menuToggle = document.querySelector("#menu-toggle");
const siteNav = document.querySelector("#site-nav");
const practiceMenu = document.querySelector("#practice-menu");
const desktop = window.matchMedia("(min-width: 1081px)");

function setMenuOpen(open) {
  menuToggle.setAttribute("aria-expanded", String(open));
  siteNav.dataset.open = String(open);
  if (!open) practiceMenu.open = false;
}

menuToggle.addEventListener("click", () => {
  setMenuOpen(menuToggle.getAttribute("aria-expanded") !== "true");
});

siteNav.addEventListener("click", (event) => {
  if (event.target.closest("a[href]:not([data-consultation])")) {
    setMenuOpen(false);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !dialog.open && practiceMenu.open) {
    practiceMenu.open = false;
    practiceMenu.querySelector("summary").focus();
    return;
  }
  if (event.key === "Escape" && !dialog.open && menuToggle.getAttribute("aria-expanded") === "true") {
    setMenuOpen(false);
    menuToggle.focus();
  }
});

document.addEventListener("click", (event) => {
  if (practiceMenu.open && !practiceMenu.contains(event.target)) practiceMenu.open = false;
});

desktop.addEventListener("change", ({ matches }) => {
  if (matches) {
    setMenuOpen(false);
  }
});

const dialog = document.querySelector("#consultation-dialog");
const form = document.querySelector("#consultation-form");
const topic = form.elements.namedItem("topic");
const question = form.elements.namedItem("question");
const result = document.querySelector("#draft-result");
const output = document.querySelector("#draft-output");
const status = document.querySelector("#draft-status");
const formatNote = dialog.querySelector("[data-booking-format]");
const formats = dialog.querySelector(".booking-formats");
let opener;

function selectedFormat() {
  return formats.querySelector(":checked").value;
}

formats.addEventListener("change", () => {
  formatNote.textContent = selectedFormat() === "online"
    ? "Согласуйте время, часовой пояс и удобный формат разговора."
    : "Приём в кабинете по предварительной записи.";
  hideDraftResult();
});

document.querySelectorAll("[data-consultation]").forEach((link) => {
  link.addEventListener("click", (event) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        typeof dialog.showModal !== "function") return;

    event.preventDefault();
    opener = link;
    setMenuOpen(false);
    if (!topic.value && link.dataset.topic) topic.value = link.dataset.topic;
    dialog.showModal();
    formats.querySelector(":checked").focus();
  });
});

dialog.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => dialog.close());
});

dialog.addEventListener("close", () => {
  if (opener?.getClientRects().length) {
    opener.focus();
  } else {
    const fallback = desktop.matches ? siteNav.querySelector("a") : menuToggle;
    fallback.focus();
  }
});

function hideDraftResult() {
  output.value = "";
  result.hidden = true;
  status.textContent = "";
}

form.addEventListener("input", () => {
  question.setCustomValidity("");
  hideDraftResult();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const message = question.value.trim();

  if (!message) {
    question.setCustomValidity(question.dataset.blankMessage || "Кратко опишите ваш вопрос.");
    question.reportValidity();
    return;
  }

  const title = output.dataset.title || "Черновик обращения";
  const topicLabel = output.dataset.topicLabel || "Тема";
  const questionLabel = output.dataset.questionLabel || "Описание вопроса";
  const format = selectedFormat() === "online" ? "Дистанционно" : "В кабинете";
  output.value = `${title}\n\n${topicLabel}: ${topic.selectedOptions[0].label}\nФормат: ${format}\n\n${questionLabel}\n${message}\n`;
  status.textContent = "";
  result.hidden = false;
  output.focus();
});

document.querySelector("#download-draft").addEventListener("click", () => {
  const draft = new Blob([output.value], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(draft);
  const link = document.createElement("a");
  link.href = url;
  link.download = "chervovik-obrashcheniya.txt";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
});

document.querySelector("#copy-draft").addEventListener("click", async () => {
  const draft = output.value;

  try {
    await navigator.clipboard.writeText(draft);
    if (!result.hidden && output.value === draft) {
      status.textContent = status.dataset.copied || "Черновик скопирован.";
    }
  } catch {
    if (!dialog.open || result.hidden || output.value !== draft) {
      return;
    }

    output.focus();
    output.select();
    status.textContent = status.dataset.copyFailed || "Текст выделен. Скопируйте его через меню или нажмите Ctrl+C.";
  }
});

function clearDraft() {
  form.reset();
  question.setCustomValidity("");
  hideDraftResult();
}

document.querySelector("#reset-draft").addEventListener("click", () => {
  clearDraft();
  status.textContent = status.dataset.resetMessage || "Черновик очищен.";
  topic.focus();
});

window.addEventListener("pagehide", clearDraft);

menuToggle.hidden = false;
const printChecklist = document.querySelector("#print-checklist");
if (printChecklist) {
  printChecklist.hidden = false;
  printChecklist.addEventListener("click", () => window.print());
}
