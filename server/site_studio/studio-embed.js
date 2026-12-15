import {decodeWidget, renderWidget} from './studio-widget.js?v=4';
const parent = document.getElementById('widget');
try {
  renderWidget(decodeWidget(location.hash.slice(1)), parent);
  new ResizeObserver(() => {
    window.parent.postMessage({type:'logotree-widget-size', height:Math.ceil(parent.getBoundingClientRect().height)}, '*');
  }).observe(parent);
} catch (error) {
  parent.textContent = error.message;
}
