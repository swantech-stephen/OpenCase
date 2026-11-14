// Scroll to top button for specific panels
window.scrollToTop = function scrollToTop() {
  const target = window.scrollToTop.target;
  if (target) {
    target.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  }
};

// Initialize buttons
function initScrollToTop() {
  const panels = ['#sidebar-left', '#workspace'];
  
  panels.forEach(selector => {
    const panel = document.querySelector(selector);
    if (panel) {
      const btn = document.createElement('button');
      btn.className = 'btn-scroll-top';
      btn.innerHTML = '↑';
      btn.title = 'Scroll to top';
      
      // Only show button when scrolled down
      const updateVisibility = () => {
        const scrolled = panel.scrollTop > 100;
        btn.classList.toggle('hidden', !scrolled);
      };

      panel.addEventListener('scroll', updateVisibility);
      
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        window.scrollToTop.target = panel;
        window.scrollToTop();
      });

      // Position the button relative to the panel
      // We'll use CSS for positioning, but we need to ensure it's inside the panel's flow or absolute
      panel.appendChild(btn);
      updateVisibility();
    }
  });
}

// Run on load
if (document.readyState === 'complete') {
  initScrollToTop();
} else {
  window.addEventListener('load', initScrollToTop);
}
