(function () {
  try {
    var seen = false;
    try { seen = !!sessionStorage.getItem("vector_intro"); } catch (e) {}
    var off = /[?&]nointro\b/.test(location.search) || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (!seen && !off) document.documentElement.classList.add("intro");
  } catch (e) {}
})();
