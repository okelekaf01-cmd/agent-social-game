// Original vector scenery, deliberately kept independent of menus and game state.
export function TavernBackdrop() {
  return <svg className="gs-tavern-art" viewBox="0 0 960 640" preserveAspectRatio="xMidYMid slice" aria-hidden="true" shapeRendering="crispEdges">
    <defs><linearGradient id="tavern-wall" x2="0" y2="1"><stop stopColor="#152833"/><stop offset="1" stopColor="#243935"/></linearGradient><radialGradient id="tavern-light"><stop stopColor="#d99d50" stopOpacity=".22"/><stop offset="1" stopColor="#d99d50" stopOpacity="0"/></radialGradient></defs>
    <path fill="url(#tavern-wall)" d="M0 0h960v640H0z"/>
    <path fill="#14242b" d="M0 0h960v24H0zM28 0h22v510H28zM410 0h24v510h-24zM912 0h26v510h-26z"/>
    <path fill="#33433a" d="M50 80h358v8H50zM436 80h476v8H436zM50 280h358v8H50zM436 280h476v8H436z"/>
    <path fill="#6c5037" d="M580 66h234v278H580z"/><path fill="#142335" d="M592 78h210v254H592z"/>
    <path fill="#243e50" d="M604 90h186v230H604z"/>
    <path fill="#b6bdaf" d="M718 110h32v8h12v32h-12v12h-30v-12h-12v-30h10z"/><path fill="#243e50" d="M738 110h25v35h-25z"/>
    <path fill="#6c5037" d="M692 78h12v254h-12zM592 202h210v12H592z"/>
    <path fill="#182b38" d="M604 277h18v43h-18zM632 265h20v55h-20zM750 260h22v60h-22zM775 286h15v34h-15z"/>
    <ellipse cx="484" cy="199" rx="185" ry="185" fill="url(#tavern-light)"/>
    <path fill="#5e4631" d="M478 24h10v108h-10zM453 132h61v12h-61zM445 144h77v82h-77zM453 226h61v12h-61z"/>
    <path fill="#efc77c" d="M456 154h55v60h-55z"/><path fill="#947047" d="M480 146h8v76h-8z"/>
    <path fill="#3c3930" d="M260 351h193v16H260zM270 367h13v95h-13zM430 367h13v95h-13z"/>
    <path fill="#597859" d="M281 302h13v49h-13zM300 326h17v25h-17z"/>
    <path fill="#192d28" d="M324 292h44v59h-44z"/><path fill="#c4aa74" d="M332 308h28v24h-28z"/>
    <path fill="#513b2e" d="M0 478h960v162H0z"/><path fill="#745338" d="M0 478h960v17H0z"/>
    <path fill="#302e27" d="M0 510h960v7H0zM0 559h960v7H0zM0 609h960v7H0zM200 495h8v65h-8zM705 495h8v65h-8zM430 566h8v43h-8z"/>
    <ellipse cx="680" cy="443" rx="199" ry="65" fill="#192b29"/><ellipse cx="680" cy="435" rx="195" ry="63" fill="#87633e"/><ellipse cx="680" cy="432" rx="175" ry="51" fill="#35634a"/>
    <path fill="#ece0ba" d="M634 407h31v44h-31zM673 408h31v44h-31z"/><path fill="#a9534a" d="M644 416h10v13h-10zM683 417h10v13h-10z"/>
    <path fill="#d3a567" d="M732 411h23v8h-23zM729 420h23v8h-23zM732 429h23v8h-23z"/>
    <path fill="#182827" d="M590 489h20v112h-20zM751 489h20v112h-20zM560 455h39v44h-39zM779 455h39v44h-39z"/>
    <path fill="#8b6844" d="M828 407h38v43h-38z"/><path fill="#e5c189" d="M838 412h18v26h-18z"/>
  </svg>;
}
