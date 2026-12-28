import type {OrderItem} from '../../api/sales';

// Allocate the order discount in cents, including the rounding remainder on the last unit.
export function returnAmount(lines:OrderItem[], line:OrderItem, total:number, used:number, quantity:number) {
  const subtotal=lines.reduce((sum,l)=>sum+Number(l.subtotal),0);
  if(!subtotal || quantity<1 || !Number.isInteger(quantity) || used+quantity>line.quantity) return 0;
  const before=lines.slice(0,lines.indexOf(line)).reduce((sum,l)=>sum+Number(l.subtotal),0);
  const cumulative=(n:number)=>Math.round(Math.round(total*100)*((before+Number(line.subtotal)*n/line.quantity)/subtotal));
  return (cumulative(used+quantity)-cumulative(used))/100;
}
