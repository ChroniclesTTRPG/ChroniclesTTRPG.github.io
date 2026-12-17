// js/storybook-intro.js
document.addEventListener("DOMContentLoaded", () => {
    const bookWrapper = document.getElementById("storybook-wrapper");
    const bookCover = document.getElementById("storybook-cover");
    const enterBtn = document.getElementById("enter-storybook-btn");
    const mainTome = document.getElementById("tome-container");

    if (!bookWrapper || !enterBtn) return;

    // Check session storage so return users don't have to watch every page load
    if (sessionStorage.getItem("hasOpenedStorybook") === "true") {
        bookWrapper.style.display = "none";
        if (mainTome) mainTome.classList.remove("tome-hidden");
        return;
    }

    enterBtn.addEventListener("click", () => {
        // Trigger opening animation
        bookWrapper.classList.add("storybook-opening");
        
        // Audio hook (Optional - uncomment if audio file available)
        // const pageTurnAudio = new Audio('assets/sounds/page-turn.mp3');
        // pageTurnAudio.play().catch(() => {});

        setTimeout(() => {
            bookWrapper.classList.add("storybook-fade-out");
            if (mainTome) mainTome.classList.remove("tome-hidden");
            
            setTimeout(() => {
                bookWrapper.style.display = "none";
                sessionStorage.setItem("hasOpenedStorybook", "true");
            }, 800);
        }, 1800);
    });
});

window.replayIntroAnimation = () => {
    sessionStorage.removeItem("hasOpenedStorybook");
    window.location.reload();
};