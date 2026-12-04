const store = "https://www.systemautoparts.com.br/";
const courses = new Map([
  ["palio", ["Palio Fire", "treinamento-de-direcao-hidraulica-palio-fire"]],
  ["gol", ["Gol G5", "curso-de-reparo-da-caixa-de-direcao-hidraulica-volkswagen-gol-g5"]],
  ["fiesta", ["Fiesta Rocam", "curso-de-reparo-da-caixa-de-direcao-hidraulica-ford-fiesta-rocam"]],
  ["s10", ["S10 e Blazer", "curso-de-reparo-da-caixa-de-direcao-hidraulica-chevrolet-s10-e-blazer"]],
  ["corsa", ["Corsa DHB", "curso-de-reparo-da-caixa-de-direcao-hidraulica-chevrolet-corsa-dhb"]],
  ["monza", ["Monza DHB", "curso-de-reparo-da-caixa-de-direcao-hidraulica-chevrolet-monza-dhb"]],
  ["peugeot", ["Peugeot 206", "curso-de-reparo-da-caixa-de-direcao-hidraulica-peugeot-206-koyo-jtekt"]],
  ["civic", ["Honda Civic", "curso-de-reparo-da-caixa-de-direcao-hidraulica-honda-civic-showa"]],
  ["escort", ["Ford Escort", "curso-de-reparo-da-caixa-de-direcao-hidraulica-ford-escort"]],
  ["astra", ["Chevrolet Astra", "curso-de-reparo-da-caixa-de-direcao-hidraulica-chevrolet-astra-dhb"]],
]);

const picks = new URLSearchParams(location.search).getAll("curso");
const selection = picks.length === 1 ? picks[0] : "";
const directOffers = new Map([
  ["pack", "academia-da-direcao-hidraulica-pacote-com-10-cursos"],
  ["diagnostico", "diagnostico-e-reparo-de-direcao-hidraulica"],
]);

if (directOffers.has(selection)) {
  location.replace(store + directOffers.get(selection) + "/");
} else {
  const picker = document.querySelector("#course-picker");
  const select = document.querySelector("#course-select");
  const details = document.querySelector("#selected-details");
  const name = document.querySelector("#selected-name");
  const single = document.querySelector("#single-link");

  function showCourse(slug) {
    const course = courses.get(slug);
    details.hidden = !course;
    single.hidden = !course;
    if (course) {
      name.textContent = course[0];
      single.href = store + course[1] + "/";
    } else {
      single.removeAttribute("href");
    }
  }

  if (courses.has(selection)) {
    showCourse(selection);
  } else {
    for (const [slug, [title]] of courses) {
      select.add(new Option(title, slug));
    }
    picker.hidden = false;
    select.addEventListener("change", () => showCourse(select.value));
  }
}
