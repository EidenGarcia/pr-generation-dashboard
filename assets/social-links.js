// Your social links for the footer.
// Paste each link between the quotes. A link left empty stays hidden on the page.
const LINKEDIN = "https://www.linkedin.com/company/pr-generation/";
const INSTAGRAM = "https://www.instagram.com/prgenerationedu/";

// Nothing to change below this line.
for (const [id, url] of [["sf-linkedin", LINKEDIN], ["sf-instagram", INSTAGRAM]]) {
  const li = document.getElementById(id), link = url.trim();
  if (!li || !/^https:\/\//.test(link)) continue;
  const a = li.querySelector("a");
  a.href = link;
  if (id === "sf-instagram") a.textContent = "@" + new URL(link).pathname.split("/").filter(Boolean)[0];
  li.hidden = false;
}
