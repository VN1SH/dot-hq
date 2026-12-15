function office(canvas, people, reduced) {
  const c=canvas.getContext('2d',{alpha:false}), W=480,H=414
  c.imageSmoothingEnabled=false
  const dark='#151a34', edge='#232744', wall='#354369', beam='#45567a', rim='#7687aa', mint='#62edd6', warm='#ffd28a'
  function r(x,y,w,h,k){c.fillStyle=k;c.fillRect(Math.round(x),Math.round(y),w,h)}
  function box(x,y,w,h,k,b=dark,n=2){r(x,y,w,h,b);r(x+n,y+n,w-2*n,h-2*n,k)}
  function stripe(x,y,w,n,k,s=3){for(let i=0;i<n;i++)r(x,y+i*s,w,1,k)}
  let seed=21767
  const rnd=n=>{seed=(seed*16807)%2147483647;return seed%n}
  const sprite=(x,y,rows,p,s=1)=>rows.forEach((row,j)=>[...row].forEach((a,i)=>{if(p[a])r(x+i*s,y+j*s,s,s,p[a])}))
  function plant(x,y,size=1) {
    sprite(x-8*size,y-size*21,[
      '        aa      ','       abba     ','  aaa  abba     ',' aabba abba  aa ',
      ' aabca  bba aba ','  abcca bba bca ','   bbca ba acca ','    bca ba cca  ',
      ' aa  ca ca ca   ',' abba ca c c aa ','  abba c c aaba ','    abac c aba  ',
      '      cacaca    ','   ddddddddddd  ','   deeeeeeeefd  ','   deeeeeeeefd  ',
      '    dggggggfd   ','    deeeeeefd   ','    deeeeeefd   ','    dfffffffd   ','    ddddddddd   '
    ],{a:'#24605c',b:'#54d8a7',c:'#2a9a82',d:dark,e:'#ba745e',f:'#804e54',g:'#f6b277'},size)
  }
  function skyline(t) {
    r(0,0,W,86,wall)
    box(53,3,374,65,'#43558a',edge,3)
    ;['#465d9c','#5068a1','#6977af','#857fb1','#a08cb6','#c194ae','#e69e9f','#ffb68e','#ffd79b'].forEach((k,i)=>r(56,6+i*6,368,6,k))
    for(let i=0;i<30;i++){const x=58+rnd(360),y=8+rnd(21);r(x,y,1+(Math.floor(t/3+i)%9===0?1:0),1,'#ffe9d9')}
    for(let i=0;i<6;i++){let x=58+((rnd(332)+Math.floor(t/30))%328), y=17+rnd(17);r(x,y,23,2,'#edbbb963');r(x+10,y-2,10,2,'#edbbb963');r(x+22,y+1,12,1,'#edbbb963')}
    for(let j=-10;j<=10;j++){const dx=Math.round(Math.sqrt(106-j*j));r(332-dx,33+j,dx*2,1,(j<4?'#ffedbb':'#ffdab0'))}
    for(let i=0;i<2;i++)for(let x=56;x<416;){
      const w=Math.min(424-x,8+rnd(17)), h=7+rnd(i?21:29), y=62-h
      let col=i?(rnd(2)?'#34466e':'#2a3963'):'#5f6892'
      r(x,y,w,h,col); r(x+w-3,y,3,h,'#37447266')
      if(rnd(2)){r(x+3,y-3,6,3,col);r(x+6,y-9,1,6,col);r(x+6,y-9,1,1,t%12<9?'#ff998f':col)}
      for(let a=2;a<w-2;a+=4)for(let b=3;b<h-2;b+=5)if(!rnd(3)) r(x+a,y+b,2,2,i?(rnd(3)?'#7a97ba':'#ffd69f'):'#ad9bad')
      x+=w
    }
    r(56,57,368,5,'#252f54');r(56,58,368,1,'#546996')
    const train=(t*2%560)-110
    for(let i=0;i<3;i++){let x=train+31*i;if(x<56||x>394)continue;r(x,54,29,5,'#788bbc');r(x+1,55,27,2,'#ffe4a8');for(let j=1;j<28;j+=5)r(x+j,55,1,2,'#7183b3')}
    for(let x=56;x<424;x+=46){r(x,6,3,57,edge);r(x+3,6,1,57,beam);r(x+3,6,1,1,rim)}
    r(54,18,372,2,edge);r(54,20,372,1,'#ffffff36')
    r(51,62,378,5,edge);r(51,62,378,1,rim);r(52,63,376,1,beam)
    r(0,0,W,5,edge);r(0,4,W,1,'#697ba2')
    for(const a of [7,428]){r(a,4,45,65,'#2a3559');for(let i=0;i<7;i++)r(a+3+i*6,4,2,65,wall)}
    for(const a of [12,144,333,454])for(let i=0;i<6;i++){let x=a+i*3-5,h=4+rnd(16);r(x,5,1,h,'#244c54');for(let j=4;j<h;j+=4)r(x-1,5+j,3,2,rnd(2)?'#2b8879':'#55ba93')}
    for(const a of [103,373]){
      r(a,0,2,17,dark);r(a-4,16,10,3,edge);r(a-7,19,16,3,edge);r(a-10,22,22,3,edge);r(a-8,24,18,2,warm);r(a-5,26,12,1,'#fff0be')
      for(let j=0;j<19;j++)r(a-9-j,27+j,20+2*j,1,'#ffe3ac0c')
    }
    r(194,0,2,15,edge);r(284,0,2,15,edge)
    box(187,10,106,28,'#202b47',dark);box(190,13,100,22,'#202b47','#3f6476',1)
    const type={D:['11110','10001','10001','10001','10001','10001','11110'],O:['01110','10001','10001','10001','10001','10001','01110'],T:['11111','00100','00100','00100','00100','00100','00100'],H:['10001','10001','10001','11111','10001','10001','10001'],Q:['01110','10001','10001','10001','10101','10010','01101']}
    ;[...'DOTHQ'].forEach((letter,i)=>sprite(207+i*12+(i>2?6:0),17,type[letter],{1:i<3?mint:warm},2))
    r(197,23,4,2,mint);r(279,23,4,2,warm)
  }
  function locker(x,y,n) {
    box(x,y,52,n*15+8,'#515a7b')
    for(let i=0;i<n;i++){let yy=y+4+i*15;r(x+3,yy,46,12,'#252c4d');r(x+3,yy+12,46,1,'#8287a4')
      if(i===1){for(let j=0;j<3;j++){box(x+4+j*15,yy+2,14,10,'#687ba0',dark,1);r(x+9+j*15,yy+4,5,2,'#bdc6cf')}}
      else for(let xx=4;xx<44;){let w=2+rnd(4),h=6+rnd(6);r(x+xx,yy+12-h,w,h,['#cc776a','#edc578','#7ba0ba','#54b9a8','#8677ad'][rnd(5)]);r(x+xx,yy+14-h,w,1,'#ffffff7a');xx+=1+w}
    }
  }
  function tank(x,y,t) {
    box(x,y,55,28,'#255070')
    r(x+2,y+4,51,1,'#70e3da');r(x+2,y+5,51,3,'#357790')
    r(x+2,y+23,51,3,'#a98b74')
    for(let i=0;i<15;i++){let a=rnd(2)?x+3+rnd(11):x+42+rnd(8),b=rnd(13);r(a,y+23-b,2,b+1,rnd(2)?'#408a7c':'#59ba8c')}
    for(let i=0;i<6;i++)r(x+5+rnd(44),y+6+((i*7+30-Math.floor(t/3)%15)%15),1,1,'#c6f3ee')
    for(let i=0;i<3;i++){let d=(t/2+i*22)%62, xx=x+10+(d<31?d:62-d),yy=y+9+i*5+Math.sin(t/16+i)
      r(xx,yy,5,3,i===0?'#ff9673':warm);r(xx+(d<31?-2:5),yy,2,2,'#ffc48d');r(xx+(d<31?3:1),yy,1,1,dark)}
    r(x+5,y+6,2,14,'#ffffff2a')
  }
  function furniture(t){
    r(0,69,W,13,'#354269');r(0,79,W,5,edge);r(0,82,W,1,rim)
    for(let j=0;84+j*10<H;j++){let y=84+j*10;r(0,y,W,10,'#525470')
      for(let i=-1;i<8;i++){let x=i*74+(j%3)*25;r(x,y,73,9,['#565a76','#575977','#5f5f7c','#595c77'][rnd(4)]);r(x,y,73,1,'#6a6b86')
        for(let a=0;a<5;a++)r(x+5+rnd(49),y+2+rnd(6),4+rnd(12),1,'#ffffff0c')}
    }
    r(0,84,W,8,'#25284445')
    for(let y=84;y<180;y++){for(let x=95;x<426;x+=90)r(x-(y-84)*.45,y,42,1,'#f9b2860b')}
    box(125,176,230,228,'#3c4b6d','#323753')
    box(129,180,222,220,'#3b4867','#708398',1)
    for(let i=0;i<22;i++){r(135+i*10,184,4,1,'#677d95');r(135+i*10,395,4,1,'#677d95')}
    for(let i=0;i<36;i++){r(122,184+i*6,4,2,'#465272');r(354,184+i*6,4,2,'#465272')}
    for(let i=0;i<8;i++)for(let j=0;j<22;j++)r(140+i*28,193+j*9,3,1,'#405272')
    r(4,96,55,5,'#2a304596');locker(4,43,3);plant(21,44)
    r(422,96,58,5,'#2a304596');locker(423,76,1);tank(422,49,t)
    plant(450,49)
    // Wall calendar and tool board
    box(135,46,37,29,'#a47865');r(138,48,31,1,'#d4a376')
    for(let i=0;i<5;i++){let x=139+i%3*10,y=51+Math.floor(i/3)*10;r(x,y,8,9,['#f1dfb6','#8ccaca','#ef997e'][i%3]);r(x+3,y,2,2,edge);r(x+2,y+4,4,1,'#424e6f61')}
    box(306,46,36,27,'#7a90b2');r(308,48,32,23,'#ded6bc');r(308,48,32,5,'#b27170')
    for(let i=0;i<7;i++)for(let j=0;j<3;j++)r(311+i*4,56+j*4,2,2,i===3&&j===2?'#c45e5e':'#8390a5')
    plant(74,104,2);plant(399,104,2)
    // The central planter separates the work bays from the lower lounge.
    r(205,263,70,6,'#252b4f');box(207,244,66,20,'#885769')
    r(209,246,62,3,'#e3a27b');r(212,253,56,7,'#b5796d')
    for(let i of [217,232,247,262]){r(i,252,2,9,'#915b5c');plant(i,245,i===232||i===247?2:1)}
    plant(25,184,2);plant(452,243,2)
    // Move the entire lounge as one unit, preserving pixel coordinates.
    c.save()
    c.translate(0,120)
    // A soft bench & curled sleeping cat
    r(6,256,92,6,'#30344d90');box(8,213,81,42,'#38425f');box(10,214,77,26,'#98607d',dark,1)
    for(let i=0;i<2;i++){box(14+35*i,217,34,18,'#b7788c','#874f71',1);r(15+35*i,217,32,2,'#e2989d');box(14+35*i,235,34,11,'#cd8496','#723d66',1)}
    for(let x of [6,81]){box(x,230,11,24,'#884c70');r(x+2,232,7,4,'#e18d96')}
    r(16,253,65,3,edge);r(15,256,6,3,dark);r(75,256,6,3,dark)
    let cy=225+(t%24<14?0:1)
    sprite(26,cy,['  a    a           ',' aba  aba aaaaaaa  ',' abbaabbaabbbbbbaa ',' abbbbbbbbbbbbbbaa ',' abdbbdbbccbbbbcba ',' aacccccaaccccccaa ','  aaaaaaaaaaaaaa   '],{a:'#663c4c',b:'#e99b61',c:'#ffd296',d:edge},2)
    plant(92,263,2)
    // Vending machine and standing coffee bar
    r(425,261,51,5,'#222e4b88');box(427,195,46,68,'#814d6d');r(429,197,42,3,'#dd8394');box(431,200,38,35,'#32567a')
    for(let i=0;i<4;i++)for(let j=0;j<3;j++){let xx=434+i*8,yy=204+j*10;r(xx,yy,5,7,['#f89879','#f7cc78','#8acce0','#83d9ba'][rnd(4)]);r(xx+1,yy-1,3,1,rim);r(xx,yy+2,5,2,'#fffcdab5');r(xx-1,yy+7,9,1,edge)}
    r(431,237,22,2,'#f79da1');box(457,237,11,8,dark);r(459,239,7,2,mint)
    box(433,247,31,10,'#2d2c47');r(436,249,25,2,dark)
    plant(453,196,2);box(382,231,45,28,'#675571');r(384,233,41,3,'#d29a79');r(404,237,2,20,edge)
    box(388,212,19,20,'#525c70');box(390,216,15,13,edge);r(394,222,7,5,warm);r(392,214,7,1,mint);r(413,226,6,5,'#e2d8b8');r(418,227,3,3,'#e2d8b8')
    c.restore()
    // Two small server stacks
    for(let x of [6,452]){box(x,114,22,32,'#354361');for(let i=0;i<4;i++){r(x+3,117+i*7,16,5,edge);r(x+5,119+i*7,2,1,(t+i)%6<4?mint:warm);r(x+10,119+i*7,6,1,'#576b87')}}
  }
  function station(x,y,index,t){
    const p=people[index],a=p?p.color:'#6c80a1',active=p&&p.status==='running'
    r(x-50,y+18,101,7,'#26294277');r(x-35,y+25,70,2,'#2629424a')
    box(x-17,y-21,34,39,'#39405e');r(x-13,y-19,26,2,'#647495')
    for(let i of [-1,1]){let xx=x+i*39;box(xx-6,y+5,12,18,'#3e4867');r(xx-4,y+10,8,1,'#8494ab')}
    box(x-48,y-6,96,19,'#945f5b');r(x-46,y-4,92,10,'#d09670');r(x-46,y-4,92,2,'#f2bd88');r(x-46,y+6,92,2,'#f6c892')
    r(x-45,y+9,90,1,'#79464a')
    if(p){
      const skin=p.tone||'#e6e2dc'
      if(!p.placeholder&&p.status!=='unknown'){
        const bx=x+17, by=y-36
        box(bx,by,17,13,a,dark,1)
        r(bx+2,by+13,4,1,dark);r(bx+2,by+12,3,1,a);r(bx+2,by+14,2,1,dark)
        if(active){for(let k=0;k<3;k++)r(bx+3+k*4,by+6-(Math.floor(t/2)%3===k?2:0),3,3,dark)}
        else{
          const glyph={
            blocked:['00100','00100','00100','00000','00100'],
            waiting:['01110','00010','00110','00000','00100'],
            queued:['00000','01010','01010','01010','00000'],
            completed:['00000','00001','10010','01100','00000'],
            failed:['10001','01010','00100','01010','10001'],
            cancelled:['00000','00000','11111','00000','00000']
          }[p.status]
          if(glyph)sprite(bx+4,by+2,glyph,{1:dark},2)
        }
      }
      let dy=(active&&t%9<4)||(!active&&t%32<15)?1:0
      let yy=y-26+dy
      r(x-11,y-11,22,13,dark);r(x-9,y-10,18,11,skin)
      r(x-4,y-6,8,5,a)
      if(index===0){r(x-1,yy-7,2,6,dark);r(x-2,yy-8,4,4,a);r(x-1,yy-8,2,2,'#fff8bd')}
      else if(index%2){for(let j of [-1,1]){r(x+8*j-3,yy-4,6,7,dark);r(x+8*j-2,yy-2,4,5,skin)}}
      else{r(x-5,yy-4,9,5,dark);r(x-3,yy-3,6,3,a)}
      r(x-14,yy+2,28,15,dark);r(x-11,yy,22,19,dark);r(x-12,yy+3,24,12,skin);r(x-10,yy+2,20,15,skin)
      r(x-8,yy+2,16,1,'#ffffff99')
      for(let j of [-1,1]){r(x+14*j-2,yy+6,4,7,dark);r(x+14*j-1,yy+7,2,5,a)}
      r(x-10,yy+5,20,10,'#152440');r(x-8,yy+4,16,1,'#33415f')
      let blink=(t+index*7)%31===0
      for(let j of [-1,1])r(x+4*j-1,yy+(blink?9:7),2,blink?1:4,'#9fffea')
      r(x-1,yy+12,3,1,'#a2dace')
      for(let i of [-1,1]){let y1=y-4+((active&&(t+i)%4===0)?-2:0);box(x+i*11-4,y1,8,6,skin,dark,1)}
    }
    let xx=x+(index>0&&index%2===0?25:-25)
    box(xx-13,y-19,26,18,'#52637e');r(xx-10,y-16,20,12,'#1b2947')
    for(let j=0;j<4;j++){let width=active?4+(j*5+t%5)%12:[14,7,10,5][j];r(xx-8,y-14+j*2,width,1,p?(j%2?a:'#6b9fc4'):'#334568')}
    r(xx-4,y-1,8,3,edge);r(xx-7,y+1,14,2,edge)
    r(x-10,y+1,20,4,edge);r(x-9,y+2,18,1,rim);r(x-6,y+4,12,1,rim)
    xx=x-(xx-x)
    r(xx-3,y-5,8,7,edge);r(xx-2,y-5,6,6,p?warm:'#9c8583');r(xx+4,y-4,3,4,'#cc9a7b');r(xx-1,y-4,4,1,'#674757')
    if(index===0)plant(x+36,y+4)
    else{r(xx+6,y+1,9,3,edge);r(xx+6,y,9,2,'#f3d69c')}
  }
  function draw(t) {
    seed=21767
    skyline(t);furniture(t)
    POS.forEach(([x,y],i)=>station(x,y,i,t))
  }
  draw(0)
  if(reduced)return ()=>{}
  let tick=0
  const timer=setInterval(()=>{if(!document.hidden && canvas.isConnected)draw(++tick)},170)
  return ()=>clearInterval(timer)
}
