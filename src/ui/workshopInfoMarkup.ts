/**
 * Static markup for the simplified left workshop information panel.
 * All detailed sections are collapsed by default; permanently visible controls
 * remain outside the details stack.
 */
export const WORKSHOP_INFO_CARD_MARKUP = `
    <section class="workshop-info-card" aria-label="Build information">
      <div class="workshop-info-topline">
        <span class="eyebrow">Assembly workshop</span>
        <button type="button" class="workshop-link-button" data-workshop="back">\u2190 Missions</button>
      </div>
      <h2 id="workshop-mission-title">Choose a mission</h2>
      <dl class="workshop-info-list">
        <div><dt>Mission</dt><dd id="workshop-mission-name">\u2014</dd></div>
        <div><dt>Frame</dt><dd id="workshop-frame-name">No frame installed</dd></div>
        <div><dt>Propulsion</dt><dd id="workshop-propulsion-label">Standard single-motor</dd></div>
        <div><dt>Build progress</dt><dd id="workshop-progress-label">0 / 6</dd></div>
        <div><dt>Total mass</dt><dd id="workshop-mass">--</dd></div>
        <div id="workshop-mtow-row"><dt>Mass / MTOW</dt><dd id="workshop-mtow">--</dd></div>
        <div><dt>Estimated flight time</dt><dd id="workshop-flight-time">--</dd></div>
        <div><dt>Thrust-to-weight ratio</dt><dd id="workshop-thrust-to-weight">--</dd></div>
      </dl>
      <div class="workshop-progress-track" role="progressbar" aria-label="Build progress" aria-valuemin="0" aria-valuemax="6" aria-valuenow="0">
        <span id="workshop-progress-fill"></span>
      </div>
      <div id="workshop-payload-control" class="workshop-payload-control"></div>
      <div id="workshop-status-block" class="workshop-status-block" data-state="incomplete" role="status" aria-live="polite">
        <span id="workshop-status-badge" class="workshop-status-badge" data-state="incomplete">Incomplete</span>
        <span id="workshop-status-line" class="workshop-status-line">Select the frame ghost or open the catalogue to begin.</span>
      </div>
      <div class="workshop-info-actions">
        <button type="button" class="workshop-action-button" data-workshop="catalogue" aria-expanded="false">Component catalogue</button>
      </div>
      <div class="workshop-details-stack">
        <details id="workshop-mass-breakdown" class="workshop-details workshop-mass-breakdown">
          <summary>Mass breakdown</summary>
          <div id="workshop-mass-breakdown-content" class="workshop-mass-breakdown-content"></div>
        </details>
        <details id="workshop-performance-details" class="workshop-details workshop-performance-details">
          <summary>Electrical and performance details</summary>
          <dl class="workshop-performance-grid">
            <div><dt>Average current</dt><dd id="workshop-performance-average-current">--</dd></div>
            <div><dt>Maximum current</dt><dd id="workshop-performance-maximum-current">--</dd></div>
            <div><dt>Average power</dt><dd id="workshop-performance-average-power">--</dd></div>
            <div><dt>Total thrust</dt><dd id="workshop-performance-total-thrust">--</dd></div>
            <div><dt>Battery energy</dt><dd id="workshop-performance-battery-energy">--</dd></div>
            <div><dt>Usable battery energy</dt><dd id="workshop-performance-usable-battery-energy">--</dd></div>
            <div><dt>Required voltage</dt><dd id="workshop-performance-required-voltage">--</dd></div>
            <div id="workshop-performance-provenance-row" hidden><dt>Performance basis</dt><dd id="workshop-performance-provenance">--</dd></div>
          </dl>
        </details>
        <details id="workshop-validation-details" class="workshop-details workshop-validation-details">
          <summary>Detailed validation messages <span id="workshop-validation-count" class="workshop-details-count" hidden></span></summary>
          <ul id="workshop-validation-messages" class="workshop-validation-messages"></ul>
        </details>
      </div>
    </section>
  `;
