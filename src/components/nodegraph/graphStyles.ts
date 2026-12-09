/** Scoped dark React Flow theme & glowing handle/edge aesthetics (injected once by the canvas). */
export const NODE_FLOW_STYLES = `
        .glyphart-node-flow .react-flow__node {
          background: transparent;
          border: none;
          padding: 0;
        }
        .glyphart-node-flow .react-flow__handle.glyphart-handle {
          width: 12px;
          height: 12px;
          border-radius: 999px;
          border: 2px solid #05060a;
          transition: transform 150ms ease, box-shadow 150ms ease;
        }
        .glyphart-node-flow .react-flow__handle.glyphart-handle-sky {
          background: #38bdf8;
          box-shadow: 0 0 12px rgba(56, 189, 248, 0.9), 0 0 4px #ffffff;
        }
        .glyphart-node-flow .react-flow__handle.glyphart-handle-purple {
          background: #a855f7;
          box-shadow: 0 0 12px rgba(168, 85, 247, 0.9), 0 0 4px #ffffff;
        }
        .glyphart-node-flow .react-flow__handle.glyphart-handle-emerald {
          background: #34d399;
          box-shadow: 0 0 12px rgba(52, 211, 153, 0.9), 0 0 4px #ffffff;
        }
        .glyphart-node-flow .react-flow__handle.glyphart-handle:hover {
          transform: scale(1.3);
        }
        .glyphart-node-flow .react-flow__edge.selected .react-flow__edge-path {
          stroke: #ffffff !important;
          stroke-width: 3.2px !important;
          filter: drop-shadow(0 0 10px rgba(255, 255, 255, 0.9)) !important;
        }
        .glyphart-node-flow .react-flow__connection-path {
          stroke: #38bdf8;
          stroke-width: 2.5;
          filter: drop-shadow(0 0 8px rgba(56, 189, 248, 0.85));
        }
        .glyphart-node-flow .react-flow__controls {
          background: rgba(10, 13, 22, 0.92);
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 12px;
          overflow: hidden;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.65);
        }
        .glyphart-node-flow .react-flow__controls-button {
          background: transparent;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          color: rgba(255, 255, 255, 0.72);
          fill: rgba(255, 255, 255, 0.72);
        }
        .glyphart-node-flow .react-flow__controls-button:hover {
          background: rgba(56, 189, 248, 0.16);
          color: #ffffff;
          fill: #ffffff;
        }
        .glyphart-node-flow .react-flow__minimap {
          background: rgba(8, 10, 18, 0.92);
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 12px;
          overflow: hidden;
        }
        input[type="range"].studio-slider.node-slider-purple::-webkit-slider-thumb {
          background: #a855f7;
          box-shadow: 0 0 10px rgba(168, 85, 247, 0.75);
        }
        input[type="range"].studio-slider.node-slider-purple::-moz-range-thumb {
          background: #a855f7;
          box-shadow: 0 0 10px rgba(168, 85, 247, 0.75);
        }
        input[type="range"].studio-slider.node-slider-emerald::-webkit-slider-thumb {
          background: #34d399;
          box-shadow: 0 0 10px rgba(52, 211, 153, 0.75);
        }
        input[type="range"].studio-slider.node-slider-emerald::-moz-range-thumb {
          background: #34d399;
          box-shadow: 0 0 10px rgba(52, 211, 153, 0.75);
        }
      `;
