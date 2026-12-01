
import { useEffect, useRef, useState } from 'react';
import './sectionNavigation.css';

export default function SectionNavigation({
  sections = []
}) {
  const [active, setActive] = useState(
    sections[0]?.id || ''
  );

  const navigationRef = useRef(null);
  const scrollingUntil = useRef(0);

  function getOffset() {
    const navigation = navigationRef.current;

    if (!navigation) return 90;

    const stickyTop =
      parseFloat(getComputedStyle(navigation).top) || 0;

    return stickyTop + navigation.offsetHeight + 20;
  }

  function scrollToSection(event, id) {
    event.preventDefault();

    const section = document.getElementById(id);

    if (!section) return;

    setActive(id);

    // Respect reduced-motion accessibility settings.
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    scrollingUntil.current =
      Date.now() + (reducedMotion ? 0 : 1000);

    const position =
      section.getBoundingClientRect().top +
      window.scrollY -
      getOffset();

    window.scrollTo({
      top: Math.max(0, position),
      behavior: reducedMotion ? 'instant' : 'smooth'
    });
  }

  useEffect(() => {
    let frame = null;

    function updateActiveSection() {
      frame = null;

      if (Date.now() < scrollingUntil.current) {
        return;
      }

      const offset = getOffset() + 30;

      const availableSections = sections.filter(
        section => document.getElementById(section.id)
      );

      if (!availableSections.length) return;

      let current = availableSections[0].id;

      for (const section of availableSections) {
        const element =
          document.getElementById(section.id);

        if (
          element.getBoundingClientRect().top <= offset
        ) {
          current = section.id;
        }
      }

      // Highlight the last section at the bottom of the page.
      const documentHeight =
        document.documentElement.scrollHeight;

      if (
        documentHeight > window.innerHeight + 5 &&
        window.scrollY + window.innerHeight >=
        documentHeight - 5
      ) {
        current =
          availableSections[
            availableSections.length - 1
          ].id;
      }

      setActive(current);
    }

    function handleScroll() {
      if (frame !== null) return;

      frame = requestAnimationFrame(
        updateActiveSection
      );
    }

    updateActiveSection();

    window.addEventListener(
      'scroll',
      handleScroll,
      { passive: true }
    );

    window.addEventListener(
      'resize',
      handleScroll
    );

    const observer = new ResizeObserver(handleScroll);

    observer.observe(document.body);

    return () => {
      window.removeEventListener(
        'scroll',
        handleScroll
      );

      window.removeEventListener(
        'resize',
        handleScroll
      );

      observer.disconnect();

      if (frame !== null) {
        cancelAnimationFrame(frame);
      }
    };
  }, [sections]);

  if (!sections.length) return null;

  return (
    <nav
      ref={navigationRef}
      className="section-navigation"
      aria-label="Quick page navigation"
    >

      <div className="section-navigation-label">

        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M8 6h13M8 12h13M8 18h13"/>
          <circle cx="3" cy="6" r="1"/>
          <circle cx="3" cy="12" r="1"/>
          <circle cx="3" cy="18" r="1"/>
        </svg>

        <span>Quick Links</span>

      </div>

      <div className="section-navigation-links">

        {sections.map(section => (

          <a
            key={section.id}
            href={`#${section.id}`}
            className={[
              'section-navigation-link',
              active === section.id
                ? 'is-active'
                : ''
            ].join(' ')}
            aria-current={
              active === section.id
                ? 'location'
                : undefined
            }
            onClick={event =>
              scrollToSection(event, section.id)
            }
          >
            {section.label}
          </a>

        ))}

      </div>

    </nav>
  );
}
