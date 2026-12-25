// Your social links for the footer.
// Paste each link between the quotes. A link left empty stays hidden on the page.
const LINKEDIN = "";   // example: https://www.linkedin.com/company/your-page
const INSTAGRAM = "";  // example: https://www.instagram.com/your-username

// Nothing to change below this line.
for (const [id, url] of [["sf-linkedin", LINKEDIN], ["sf-instagram", INSTAGRAM]]) {
  const li = document.getElementById(id), link = url.trim();
  if (!li || !/^https:\/\//.test(link)) continue;
  const a = li.querySelector("a");
  a.href = link;
  if (id === "sf-instagram") a.textContent = "@" + new URL(link).pathname.split("/").filter(Boolean)[0];
  li.hidden = false;
}
