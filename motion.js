'use strict';

(() => {
  const { gsap, SplitText, MotionPathPlugin, DrawSVGPlugin } = window;
  if (!gsap) return;

  gsap.registerPlugin(...[SplitText, MotionPathPlugin, DrawSVGPlugin].filter(Boolean));
  const modes = document.getElementById('modes');
  const cover = document.querySelector('.cover');
  const hero = cover.closest('[data-enter]');
  let introPlayed = false;

  function buildIntro() {
    const title = cover.querySelector('h1');
    const split = SplitText?.create(cover.querySelectorAll('[data-split]'), {
      type:'chars', tag:'span', mask:'chars', charsClass:'hero-char', aria:'auto'
    });
    const greenTrace = cover.querySelector('#radar-trace-up');
    const redTrace = cover.querySelector('#radar-trace-down');
    const endpoint = cover.querySelector('.radar-node-end');
    const signal = cover.querySelector('.radar-signal');
    const echo = cover.querySelector('.radar-echo');
    const arrival = cover.querySelector('.radar-arrival');

    const textScene = gsap.timeline({defaults:{ease:'power3.out'}});
    textScene.from(split?.chars.length ? split.chars : title, {
      yPercent:88, opacity:0, duration:.56, stagger:.035,
      clearProps:'transform,opacity'
    }, 0).from(cover.querySelector('p'), {
      y:9, opacity:0, duration:.38, clearProps:'transform,opacity'
    }, .28).from(cover.querySelector('.cover-action'), {
      y:6, opacity:.22, duration:.35, clearProps:'transform,opacity'
    }, .47);

    const signalScene = gsap.timeline({defaults:{ease:'power2.out'}})
      .addLabel('plot', .04)
      .addLabel('sweep', .14)
      .addLabel('arrival', 1.11);
    signalScene.from(cover.querySelector('.radar-rings'), {
      opacity:.2, scale:.96, svgOrigin:'459 191', duration:.9,
      clearProps:'transform,opacity'
    }, 0).from([redTrace, cover.querySelector('.radar-node-quiet')], {
      opacity:0, duration:.83, ease:'sine.out', clearProps:'opacity'
    }, .24).from(endpoint, {
      opacity:0, scale:.55, svgOrigin:'696 54', duration:.34, clearProps:'transform,opacity'
    }, 'arrival');

    if (DrawSVGPlugin) signalScene.fromTo(greenTrace, {drawSVG:'0%'}, {
      drawSVG:'100%', duration:1.04, ease:'power2.out', clearProps:'strokeDasharray,strokeDashoffset'
    }, 'plot');
    if (MotionPathPlugin) {
      signalScene.fromTo(signal, {opacity:0}, {opacity:1, duration:.16}, 'sweep')
        .to(signal, {
          motionPath:{path:greenTrace, start:.035, end:1, autoRotate:false},
          duration:1.01, ease:'power1.inOut'
        }, 'sweep').to(signal, {opacity:0, duration:.21, clearProps:'transform,opacity'}, 'arrival')
        .to(echo, {
          motionPath:{path:redTrace, start:.19, end:.9, autoRotate:false},
          duration:.72, ease:'sine.inOut'
        }, 'sweep+=.12')
        .to(echo,{opacity:.82,duration:.16},'sweep+=.19')
        .to(echo,{opacity:0,duration:.24,clearProps:'transform,opacity'},'sweep+=.62');
    }
    signalScene.fromTo(arrival,{scale:.43, opacity:.55, svgOrigin:'696 54'},{
      scale:1.28, opacity:0, duration:.44, ease:'power2.out', clearProps:'transform,opacity'
    },'arrival');

    const timeline = gsap.timeline({paused:true,onComplete:() => {
      split?.revert();
      markHeroEntered();
    }})
      .addLabel('reveal', 0)
      .addLabel('scan', .10)
      .add(textScene, 'reveal')
      .add(signalScene, 'scan');
    return {timeline, split};
  }

  function markHeroEntered() {
    hero.classList.remove('is-entering');
    hero.classList.add('is-entered');
  }

  function glassSelection(track, selector) {
    const shape = document.createElement('span');
    const edge = document.createElement('span');
    const reflection = document.createElement('span');
    shape.className = 'glass-selection';
    shape.setAttribute('aria-hidden','true');
    edge.className = 'glass-lens-edge';
    reflection.className = 'glass-reflection';
    shape.append(edge,reflection);
    shape.hidden = true;
    track.prepend(shape);

    const axes = Array.from({length:4}, () => ({position:0,target:0,velocity:0}));
    const [x,y,width,height] = axes;
    const response = 26;
    const damping = .8;
    const decay = response * damping;
    const frequency = response * Math.sqrt(1 - damping ** 2);
    let active = null;
    let running = false;
    let glint;

    function paint() {
      const bend = Math.max(-1,Math.min(1,x.velocity / 2400));
      const pull = Math.abs(bend) * .115;
      shape.style.transform = `translate3d(${x.position - 50 + bend * 2}px,${y.position - 22}px,0) scale(${width.position / 100 * (1 + pull)},${height.position / 44 * (1 - pull * .52)}) skewX(${bend * -4}deg)`;
      // The glass edge lags behind its body, then returns to the center at rest.
      edge.style.transform = `translate3d(${bend * -9}px,0,0) scaleX(${1 + pull * 1.5})`;
    }

    function stop() {
      running = false;
      gsap.ticker.remove(tick);
    }

    function settle() {
      for (const axis of axes) {
        axis.position = axis.target;
        axis.velocity = 0;
      }
      stop();
      paint();
    }

    // Analytical damped spring: a new destination retains both displayed position and velocity.
    function tick(_, delta) {
      const dt = Math.min(delta / 1000,.05);
      const envelope = Math.exp(-decay * dt);
      const sin = Math.sin(frequency * dt);
      const cos = Math.cos(frequency * dt);
      let moving = false;
      for (const axis of axes) {
        const offset = axis.position - axis.target;
        const slope = (axis.velocity + decay * offset) / frequency;
        const wave = offset * cos + slope * sin;
        axis.position = axis.target + envelope * wave;
        axis.velocity = envelope * (frequency * (slope * cos - offset * sin) - decay * wave);
        moving ||= Math.abs(axis.position - axis.target) > .12 || Math.abs(axis.velocity) > 4;
      }
      if (moving) paint();
      else settle();
    }

    function update(animate = true) {
      const target = track.querySelector(selector);
      if (!target || !target.offsetWidth) {
        shape.hidden = true;
        track.classList.remove('has-indicator');
        active = null;
        stop();
        glint?.kill();
        gsap.set(reflection,{opacity:0});
        return;
      }
      const w = target.offsetWidth;
      const h = target.offsetHeight;
      const measures = [target.offsetLeft + w / 2,target.offsetTop + h / 2,w,h];
      const previous = active;
      if (previous === target && axes.every((axis,index) => axis.target === measures[index])) return;
      active = target;
      for (const [index,axis] of axes.entries()) axis.target = measures[index];

      shape.hidden = false;
      track.classList.add('has-indicator');
      if (!previous || (!animate && !running)) {
        settle();
        return;
      }
      if (!running) {
        running = true;
        gsap.ticker.add(tick);
      }
      if (animate && previous !== target && reflection.getClientRects().length) {
        // Delay the reflection alone. The selected section changes immediately.
        const direction = Math.sign(measures[0] - x.position) || 1;
        glint?.kill();
        if (Number(gsap.getProperty(reflection,'opacity')) < .025) {
          gsap.set(reflection,{xPercent:-direction * 80,opacity:0});
        }
        glint = gsap.timeline({delay:.065})
          .to(reflection,{xPercent:0,opacity:.72,duration:.105,ease:'power2.out'})
          .to(reflection,{xPercent:direction * 84,opacity:0,duration:.24,ease:'power2.out'});
      }
    }

    const observer = new ResizeObserver(() => update(false));
    observer.observe(track);
    for (const control of track.querySelectorAll('a,button')) observer.observe(control);
    update(false);
    return {
      update,
      destroy() {
        observer.disconnect();
        stop();
        glint?.kill();
        track.classList.remove('has-indicator');
        shape.remove();
      }
    };
  }

  function liveRadar() {
    if (!MotionPathPlugin) return () => {};
    const path = cover.querySelector('#radar-trace-up');
    const signal = cover.querySelector('.radar-signal');
    const arrival = cover.querySelector('.radar-arrival');
    let inView = false;
    let timer;
    let sweep;

    function pulse() {
      if (!hero.classList.contains('is-entered')) return;
      sweep = gsap.timeline({defaults:{ease:'sine.inOut'}})
        .fromTo(signal, {opacity:0}, {opacity:.9,duration:.17}, 0)
        .to(signal, {motionPath:{path,start:.08,end:1},duration:1.27}, 0)
        .to(signal, {opacity:0,duration:.27,clearProps:'transform,opacity'}, 1.24)
        .fromTo(arrival, {opacity:.55,scale:.48,svgOrigin:'696 54'}, {
          opacity:0,scale:1.46,duration:.48,ease:'power2.out',clearProps:'transform,opacity'
        }, 1.25);
    }

    function sync() {
      clearInterval(timer);
      if (inView && !document.hidden) timer = setInterval(pulse, 6400);
      else {
        sweep?.revert();
        sweep = null;
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    }, {threshold:.2});
    observer.observe(cover);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      clearInterval(timer);
      sweep?.revert();
    };
  }

  function followCoverLight() {
    const light = cover.querySelector('.cover-light');
    const x = gsap.quickTo(light, 'x', {duration:.42,ease:'power3.out'});
    const y = gsap.quickTo(light, 'y', {duration:.42,ease:'power3.out'});
    const opacity = gsap.quickTo(light, 'opacity', {duration:.28,ease:'power2.out'});
    let lit = false;

    function follow(event) {
      if (event.pointerType !== 'mouse') return;
      const bounds = cover.getBoundingClientRect();
      x(event.clientX - bounds.left);
      y(event.clientY - bounds.top);
      if (!lit) opacity(1);
      lit = true;
    }

    function leave() {
      lit = false;
      opacity(0);
    }

    cover.addEventListener('pointermove', follow, {passive:true});
    cover.addEventListener('pointerleave', leave);
    return () => {
      cover.removeEventListener('pointermove', follow);
      cover.removeEventListener('pointerleave', leave);
      x.tween.kill();
      y.tween.kill();
      opacity.tween.kill();
      gsap.set(light,{clearProps:'transform,opacity'});
    };
  }

  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
    let contentTimeline;
    let headingTimeline;
    let headingSplit;
    let hubTimeline;
    let disclosureTween;
    let rowTween;
    const stopRadar = liveRadar();
    const stopLight = followCoverLight();
    const readingSelection = glassSelection(modes,'[aria-pressed="true"]');
    const menuSelection = glassSelection(document.querySelector('.nav-track'),'[aria-current="page"]');

    const canEnter = !introPlayed && !document.documentElement.classList.contains('m-enter-done');
    hero.classList.toggle('is-entering',canEnter);
    const intro = canEnter ? buildIntro() : null;
    if (!intro) markHeroEntered();
    introPlayed = true;
    const jump = document.getElementById('show-live');

    function updateVisibility() {
      const timeline = intro?.timeline;
      if (timeline && timeline.progress() < 1) timeline.paused(document.hidden);
    }

    function finishIntro(event) {
      if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
      if (intro?.timeline.progress() < 1) intro.timeline.progress(1);
    }

    if (intro) {
      document.addEventListener('visibilitychange', updateVisibility);
      jump.addEventListener('click', finishIntro);
      updateVisibility();
    }

    function revealContent(kind) {
      contentTimeline?.revert();
      const detail = document.getElementById('detail');
      const timeline = gsap.timeline({
        defaults:{ease:'power2.out', clearProps:'transform,opacity'}
      });
      if (kind === 'event') {
        timeline.addLabel('context', 0)
          .from(detail.querySelectorAll(':scope > .article-top, :scope > .headline'), {
            y:12, opacity:.45, duration:.33, stagger:.035
          }, 'context')
          .from(detail.querySelectorAll(':scope > .summary, :scope > .topic-list, :scope > .source'), {
            y:7, opacity:.63, duration:.28
          }, 'context+=0.065');
      }
      timeline.addLabel('assessment', kind === 'event' ? .10 : 0)
        .from(detail.querySelectorAll('.impact .basis, .impact .level, .impact .reason, .impact .action'), {
          y:4, opacity:.66, duration:.24, stagger:.025
        }, 'assessment');
      contentTimeline = timeline;
    }

    function finishHeading() {
      headingTimeline?.revert();
      headingTimeline = null;
      headingSplit?.revert();
      headingSplit = null;
    }

    function showHeading(heading) {
      finishHeading();
      const useChars = document.documentElement.lang !== 'en';
      if (heading.textContent.length <= 56) {
        headingSplit = SplitText?.create(heading, {
          type:useChars ? 'chars' : 'words', tag:'span', aria:'auto', smartWrap:!useChars,
          ...(useChars ? {} : {mask:'words'})
        });
      }
      const units = headingSplit?.[useChars ? 'chars' : 'words'] || [heading];
      const group = heading.closest('.hub-heading');
      headingTimeline = gsap.timeline({
        defaults:{ease:'power3.out',clearProps:'transform,opacity'},
        onComplete:() => {
          headingSplit?.revert();
          headingSplit = null;
          headingTimeline = null;
        }
      }).addLabel('title',0)
        .from(units,{y:useChars ? 11 : 14,opacity:.38,duration:.32,stagger:{amount:.12}},'title')
        .from(group.querySelectorAll('p:not(:empty), .hub-button:not([hidden])'),{y:8,opacity:.56,duration:.28},'title+=.12');
    }

    function showHub(blocks) {
      if (!blocks.length) return;
      hubTimeline?.revert();
      hubTimeline = gsap.from(blocks,{
        opacity:.48, y:12, duration:.36, stagger:{amount:.13}, ease:'power3.out',
        clearProps:'transform,opacity'
      });
    }

    function showRows(direction) {
      rowTween?.revert();
      const list = document.getElementById('event-list');
      const bounds = list.getBoundingClientRect();
      const rows = [];
      for (const item of list.children) {
        const rect = item.getBoundingClientRect();
        if (rect.top > bounds.bottom || rows.length === 6) break;
        if (rect.bottom >= bounds.top) rows.push(item);
      }
      if (!rows.length) return;
      rowTween = gsap.from(rows,{
        x:direction * 12, y:5, opacity:.58, duration:.3, stagger:.035,
        ease:'power3.out', clearProps:'transform,opacity'
      });
    }

    function disclose(event) {
      const details = event.target;
      if (!(details instanceof HTMLDetailsElement) || !details.open) return;
      const content = [...details.children].filter(node => !node.matches('summary,[hidden]'));
      if (!content.length) return;
      disclosureTween?.revert();
      disclosureTween = gsap.from(content,{
        opacity:.65,y:4,duration:.2,ease:'power2.out',clearProps:'transform,opacity'
      });
    }

    document.addEventListener('toggle', disclose, true);

    window.radarMotion = {
      mode: readingSelection.update,
      menu: menuSelection.update,
      finishIntro,
      event: () => revealContent('event'),
      impact: () => revealContent('impact'),
      rows: showRows,
      heading: showHeading,
      finishHeading,
      hub: showHub
    };

    return () => {
      readingSelection.destroy();
      menuSelection.destroy();
      stopRadar();
      stopLight();
      document.removeEventListener('visibilitychange', updateVisibility);
      jump.removeEventListener('click', finishIntro);
      document.removeEventListener('toggle', disclose, true);
      intro?.split?.revert();
      markHeroEntered();
      contentTimeline?.revert();
      hubTimeline?.revert();
      disclosureTween?.revert();
      rowTween?.revert();
      finishHeading();
      delete window.radarMotion;
    };
  });
})();
