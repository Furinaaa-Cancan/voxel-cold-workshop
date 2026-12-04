export interface Recipe {
  id: string; name: string; english: string; family: 'shake'|'ice'; ingredient: 'avocado'|'strawberry'|'mango'|'vanilla'|'chocolate';
  accent: string; pale: string; colors: string[]; description: string; ingredients: string[];
}
export const RECIPES: readonly Recipe[] = [
  {id:'avocado',name:'牛油果奶昔',english:'AVOCADO / MILK',family:'shake',ingredient:'avocado',accent:'#6e8450',pale:'#e8ecd8',colors:['#becf7b','#cbd888','#d5de97','#b7c776'],description:'绵密的果肉，慢慢搅成一杯柔和的绿。',ingredients:['牛油果','牛奶']},
  {id:'strawberry',name:'草莓奶昔',english:'STRAWBERRY / MILK',family:'shake',ingredient:'strawberry',accent:'#b46f6b',pale:'#f2e1dc',colors:['#df9b9e','#e9b0ad','#f0beb5','#d98b94'],description:'洗净、去蒂、切块。把一小份春天装进杯子。',ingredients:['草莓','牛奶']},
  {id:'mango',name:'芒果奶昔',english:'MANGO / MILK',family:'shake',ingredient:'mango',accent:'#b38a3e',pale:'#f3e8ce',colors:['#e7b353','#edc365','#f2ce78','#dca549'],description:'沿着扁核切下两片果肉，留下明亮的金黄。',ingredients:['芒果','牛奶']},
  {id:'vanilla',name:'香草冰淇淋',english:'VANILLA / SOFT SERVE',family:'ice',ingredient:'vanilla',accent:'#9a8864',pale:'#eee7d7',colors:['#ece0bb','#f3e8ca','#fff1d6','#e3d6b0'],description:'先冷冻搅拌，再转动纸杯，接住一圈圈柔软。',ingredients:['预混乳基底','香草','华夫薄片']},
  {id:'chocolate',name:'巧克力冰淇淋',english:'COCOA / SOFT SERVE',family:'ice',ingredient:'chocolate',accent:'#866052',pale:'#eaded6',colors:['#946b52','#ac8062','#bd9170','#805940'],description:'可可与乳基底慢慢混合，冷冻后挤出浓郁的螺旋。',ingredients:['预混乳基底','可可','巧克力薄片']}
];
export function getRecipe(id: string): Recipe {
  const found=RECIPES.find(r=>r.id===id); if(!found)throw new Error('未知配方：'+id); return found;
}
export interface BenchStep {start:number; view:number; name:string; note:string; station:number;}
export function recipeSteps(recipe: Recipe): BenchStep[] {
  if(recipe.family==='ice')return [
    {start:0,view:0,name:'准备基底',note:'取出预混乳基底；冷冻机和出料口已经就位。',station:0},
    {start:3.5,view:6.4,name:'加料',note:'移开上盖，将乳基底与风味原料加入料槽。',station:0},
    {start:11.3,view:12.2,name:'盖好料槽',note:'料槽封闭后，再启动冷冻搅拌。',station:1},
    {start:13,view:17,name:'冷冻搅拌',note:'低速搅拌与冷却同时进行。这是压缩时间的动画演示。',station:2},
    {start:22,view:23.8,name:'准备出料',note:'停稳搅拌，纸杯移动到出料口下方。',station:2},
    {start:25,view:28,name:'旋转接料',note:'杯子沿螺旋轨迹移动，逐圈接住冰淇淋。',station:3},
    {start:31,view:35.9,name:'完成',note:'关闭出料口，移回成品，再放上一片薄脆。',station:3}
  ];
  return [
    {start:0,view:0,name:'原果',note:recipe.description,station:0},
    {start:1.4,view:2.35,name:'清洗',note:'一壶清水淋过果皮，水珠顺着果身滑到台面，再慢慢退去。',station:0},
    {start:4.2,view:8.8,name:recipe.id==='strawberry'?'去蒂 · 切开':recipe.id==='mango'?'沿核切开':'切开 · 旋开',note:recipe.id==='strawberry'?'先去掉绿色果蒂，再将果实分开。':recipe.id==='mango'?'果核留在中间，两片果肉从左右分离。':'先摘下果蒂放到一旁，再沿果核绕切。刀具退开以后，两半再分离。',station:0},
    {start:9.55,view:recipe.id==='mango'?10.7:12.3,name:'整理果肉',note:recipe.id==='mango'?'取走果核与中间一片，两片果肉逐条去皮，再切成小块。':'取出可食部分，整理成小块，等待投料。',station:0},
    {start:13.1,view:18.6,name:'投料 · 加奶',note:'果块先到杯口上方，再落入杯中；随后加入牛奶。',station:1},
    {start:20,view:22.1,name:'搅打',note:'盖稳后启动。机身震颤与杯中旋涡同步。',station:1},
    {start:24.2,view:28.5,name:'倒入杯中',note:'停机、开盖、提壶；从把手相反一侧的壶嘴倒出。',station:3},
    {start:33.8,view:35.9,name:'完成',note:'放好吸管与装饰，留在工作台上慢慢欣赏。',station:3}
  ];
}
