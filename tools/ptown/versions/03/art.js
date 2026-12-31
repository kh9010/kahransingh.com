// The booth's drawn-by-rule parts (rays, valance, bulbs, the depth of the letters) and the names fitted to the sign.
// Put inline into both the page and its link-preview picture.
var R=document.documentElement,$=function(i){return document.getElementById(i)},ms=function(k){return parseFloat(getComputedStyle(R).getPropertyValue('--'+k))||0};
function fitSign(){
  var t=document.querySelectorAll('#nm .nm'),top=t.length>1?ms('sign-name-px'):ms('sign-name-one-px'),room=ms('sign-room-px');
  t.forEach(function(n){n.setAttribute('font-size',top);var w=n.getComputedTextLength(),z=w>room?top*room/w:top;n.setAttribute('font-size',z);
    // one name sits in the middle of the sign whatever size it comes out at
    if(t.length<2)n.setAttribute('y',200+z*.34)});
}
(function(){
  var s,i,a,b;
  for(s='',i=0;i<26;i+=2){a=i/26*6.283;b=(i+1)/26*6.283;s+='<path d="M170 450L'+(170+300*Math.cos(a))+' '+(450+300*Math.sin(a))+'L'+(170+300*Math.cos(b))+' '+(450+300*Math.sin(b))+'Z"/>'}
  $('rays').innerHTML=s;
  for(s='M45 325H345V350',i=0;i<10;i++)s+='a15 13 0 0 1-30 0';$('val').setAttribute('d',s+'Z');
  var p=document.createElementNS('http://www.w3.org/2000/svg','path');
  p.setAttribute('d','M35 298V125C35 107 47 103 63 101C90 98 97 82 111 64C129 40 161 31 195 31S261 40 279 64C293 82 300 98 327 101C343 103 355 107 355 125V298Z');
  var L=p.getTotalLength(),n=54,q;for(s='',i=0;i<n;i++){q=p.getPointAtLength(L*i/n);s+='<g transform="translate('+q.x.toFixed(1)+' '+q.y.toFixed(1)+')"><use href="#bulb" style="--i:'+i+'"/></g>'}
  $('bulbs').innerHTML=s;
  for(s='',i=6;i>0;i--){a=i>5?'var(--ink)':'var(--coral)';s+='<use href="#nm" x="'+i*.8+'" y="'+i+'" style="color:'+a+';stroke:'+a+'" stroke-width="'+(i>5?5:2)+'" stroke-linejoin="round"/>'}
  $('deep').innerHTML=s;$('nm').style.color='var(--cream)';
  fitSign();if(document.fonts)document.fonts.ready.then(fitSign);
})();
