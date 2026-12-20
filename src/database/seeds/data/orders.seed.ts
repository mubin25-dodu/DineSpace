import { OrderStatus } from '../../../order/enum/OrderStatus.enum';
import { paymentMethod } from '../../../payment/Enum/PaymentMethode.enum';
import { PaymentStatus } from '../../../payment/Enum/PaymentStatus.enum';
import { TableStatus } from '../../../tables/Enum/tablestatus.enum';
import { WithdrawalStatus } from '../../../wallet/Enum/WithdrawalStatus.enum';
import { WithdrawalType } from '../../../wallet/Enum/WithdrawalType.enum';
import { seedUuid } from '../seed-ids';
import type { SeedMenuItemSpec } from './menu.seed';
import type { SeedRestaurantSpec } from './restaurants.seed';

const FIRST_NAMES = [
  'Tanvir', 'Nusrat', 'Rafiqul', 'Farhana', 'Sajid', 'Maliha', 'Imran', 'Tasnima',
  'Ashfaq', 'Fariha', 'Nabil', 'Sadia', 'Mahmud', 'Nadia', 'Rashed', 'Sumaiya',
  'Tariq', 'Anika', 'Shafiq', 'Lamia', 'Kamrul', 'Jannat', 'Arif', 'Samira',
  'Mehedi', 'Raisa', 'Fahim', 'Tanjina', 'Zubair', 'Humaira', 'Shuvo', 'Mim',
  'Rakib', 'Nabila', 'Hasib', 'Afrin', 'Sabbir', 'Sharmin', 'Nayeem', 'Ishrat',
];

const LAST_NAMES = [
  'Ahmed', 'Jahan', 'Islam', 'Rahman', 'Hasan', 'Chowdhury', 'Hossain', 'Karim',
  'Akter', 'Sultana', 'Siddiqui', 'Mahmud', 'Uddin', 'Khan', 'Bhuiyan', 'Alam',
  'Miah', 'Sarker', 'Talukder', 'Kabir', 'Ferdous', 'Haque', 'Biswas', 'Das',
  'Patwary', 'Majumder', 'Zaman', 'Rashid', 'Khatun', 'Begum',
];

const PHONE_PREFIXES = ['017', '018', '019', '016', '015', '013'];

export const SEED_TABLE_LAYOUT: Array<{
  tableno: number;
  seatCapacity: number;
  status: TableStatus;
}> = [
  { tableno: 1, seatCapacity: 2, status: TableStatus.Available },
  { tableno: 2, seatCapacity: 2, status: TableStatus.Occupied },
  { tableno: 3, seatCapacity: 2, status: TableStatus.Available },
  { tableno: 4, seatCapacity: 4, status: TableStatus.Available },
  { tableno: 5, seatCapacity: 4, status: TableStatus.Reserved },
  { tableno: 6, seatCapacity: 4, status: TableStatus.Cleaning },
  { tableno: 7, seatCapacity: 4, status: TableStatus.Occupied },
  { tableno: 8, seatCapacity: 6, status: TableStatus.Available },
  { tableno: 9, seatCapacity: 6, status: TableStatus.Occupied },
  { tableno: 10, seatCapacity: 6, status: TableStatus.Available },
  { tableno: 11, seatCapacity: 8, status: TableStatus.Reserved },
  { tableno: 12, seatCapacity: 8, status: TableStatus.Available },
];

/** Deterministic Mulberry32 PRNG so every run generates identical realistic data. */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickPaymentMethod(r: number): paymentMethod {
  if (r < 0.38) return paymentMethod.Bkash;
  if (r < 0.60) return paymentMethod.Nagad;
  if (r < 0.80) return paymentMethod.Cash;
  if (r < 0.94) return paymentMethod.Card;
  return paymentMethod.Rocket;
}

function pickPeakHour(r: number): number {
  // Realistic restaurant rush hours: lunch (12-15) & dinner (19-22)
  if (r < 0.12) return 10 + Math.floor((r / 0.12) * 2); // 10-11
  if (r < 0.48) return 12 + Math.floor(((r - 0.12) / 0.36) * 4); // 12-15
  if (r < 0.62) return 16 + Math.floor(((r - 0.48) / 0.14) * 3); // 16-18
  return 19 + Math.floor(((r - 0.62) / 0.38) * 4); // 19-22
}

export function effectivePrice(item: SeedMenuItemSpec): number {
  return item.discountPrice !== null && item.discountPrice < item.price
    ? item.discountPrice
    : item.price;
}

export interface GeneratedOrderSeed {
  orderId: string;
  tableId: string;
  restaurantId: string;
  payable: number;
  discount: number;
  orderStatus: OrderStatus;
  orderTime: Date;
  deliveryTime: Date | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  paymentId: string;
  paymentStatus: PaymentStatus;
  paymentMethod: paymentMethod;
  transectionId: string;
  accountNumber: string;
  items: Array<{
    id: string;
    menuId: string;
    quantity: number;
    price: number;
  }>;
  addOn?: {
    id: string;
    payable: number;
    orderStatus: OrderStatus;
    orderTime: Date;
    paymentId: string;
    paymentStatus: PaymentStatus;
    paymentMethod: paymentMethod;
    transectionId: string;
    accountNumber: string;
    items: Array<{
      id: string;
      menuId: string;
      quantity: number;
      price: number;
    }>;
  };
}

export function buildSeedOrders(
  restaurants: SeedRestaurantSpec[],
  menuItems: SeedMenuItemSpec[],
  totalOrdersTarget = 3200,
): GeneratedOrderSeed[] {
  const rng = createRng(20261216);
  const now = new Date();
  const orders: GeneratedOrderSeed[] = [];
  const perRestaurant = Math.max(
    50,
    Math.floor(totalOrdersTarget / Math.max(1, restaurants.length)),
  );
  const todayPerActiveRestaurant = 8;

  for (let rIdx = 0; rIdx < restaurants.length; rIdx++) {
    const restaurant = restaurants[rIdx];
    const items = menuItems.filter(
      (m) => m.restaurantKey === restaurant.key && m.isAvailable,
    );
    if (items.length === 0) continue;

    const shortTag = restaurant.key.replace(/[^a-z]/g, '').slice(0, 6).toUpperCase();
    const todayCount =
      restaurant.isopen && !restaurant.isBanned ? todayPerActiveRestaurant : 0;
    const historicalCount = perRestaurant - todayCount;

    for (let i = 0; i < historicalCount + todayCount; i++) {
      const isToday = i >= historicalCount;
      const firstName = FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)];
      const lastName = LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)];
      const customerName = `${firstName} ${lastName}`;
      const prefix = PHONE_PREFIXES[Math.floor(rng() * PHONE_PREFIXES.length)];
      const subscriber = String(10000000 + Math.floor(rng() * 89999999));
      const customerPhone = `${prefix}${subscriber}`;
      const customerEmail = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i % 97}@dinespace.test`;

      const tableNo = Math.floor(rng() * SEED_TABLE_LAYOUT.length) + 1;
      const tableId = seedUuid(`table:${restaurant.key}:${tableNo}`);

      let orderTime: Date;
      if (isToday) {
        const minutesAgo = 8 + Math.floor(rng() * 360);
        orderTime = new Date(now.getTime() - minutesAgo * 60 * 1000);
      } else {
        // Spread across the last 365 days with slight upward growth toward recent months
        const daysAgo = 1 + Math.floor(Math.pow(rng(), 1.15) * 364);
        const date = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
        date.setHours(pickPeakHour(rng()), Math.floor(rng() * 60), Math.floor(rng() * 60), 0);
        orderTime = date;
      }

      const statusRoll = rng();
      let orderStatus: OrderStatus;
      if (isToday) {
        if (statusRoll < 0.25) orderStatus = OrderStatus.Pending;
        else if (statusRoll < 0.45) orderStatus = OrderStatus.Confirmed;
        else if (statusRoll < 0.65) orderStatus = OrderStatus.Preparing;
        else if (statusRoll < 0.82) orderStatus = OrderStatus.Ready;
        else orderStatus = OrderStatus.Completed;
      } else {
        if (statusRoll < 0.86) orderStatus = OrderStatus.Completed;
        else if (statusRoll < 0.95) orderStatus = OrderStatus.Cancled;
        else orderStatus = OrderStatus.Failed;
      }

      const method = pickPaymentMethod(rng());
      let paymentStatus: PaymentStatus;
      if (orderStatus === OrderStatus.Completed) {
        paymentStatus = PaymentStatus.Paid;
      } else if (orderStatus === OrderStatus.Cancled) {
        paymentStatus =
          method === paymentMethod.Cash
            ? PaymentStatus.Failed
            : rng() < 0.8
              ? PaymentStatus.Refund
              : PaymentStatus.ProcessingRefund;
      } else if (orderStatus === OrderStatus.Failed) {
        paymentStatus = PaymentStatus.Failed;
      } else {
        paymentStatus =
          method === paymentMethod.Cash
            ? PaymentStatus.Pending
            : PaymentStatus.Paid;
      }

      // 1 to 4 distinct menu items per order (weighted toward 2-3 items)
      const lineCount = Math.min(items.length, 1 + Math.floor(rng() * 3.4));
      const pickedIndices = new Set<number>();
      while (pickedIndices.size < lineCount) {
        // Bias slightly toward first 4 items so "Popular Now" has clear winners
        const weightedIdx =
          rng() < 0.55
            ? Math.floor(rng() * Math.min(4, items.length))
            : Math.floor(rng() * items.length);
        pickedIndices.add(weightedIdx);
      }

      const orderItems = Array.from(pickedIndices).map((menuIdx, lineIdx) => {
        const menuItem = items[menuIdx];
        const qty = rng() < 0.65 ? 1 : rng() < 0.9 ? 2 : 3;
        return {
          id: seedUuid(`oi:${restaurant.key}:${i}:${lineIdx}`),
          menuId: menuItem.id,
          quantity: qty,
          price: Number((effectivePrice(menuItem) * qty).toFixed(2)),
        };
      });

      const payable = Number(
        orderItems.reduce((sum, line) => sum + line.price, 0).toFixed(2),
      );
      const orderId = seedUuid(`ord:${restaurant.key}:${i}`);

      const seedOrder: GeneratedOrderSeed = {
        orderId,
        tableId,
        restaurantId: restaurant.id,
        payable,
        discount: 0,
        orderStatus,
        orderTime,
        deliveryTime:
          orderStatus === OrderStatus.Completed
            ? new Date(orderTime.getTime() + (20 + Math.floor(rng() * 25)) * 60 * 1000)
            : null,
        customerName,
        customerPhone,
        customerEmail,
        paymentId: seedUuid(`pay:${restaurant.key}:${i}`),
        paymentStatus,
        paymentMethod: method,
        transectionId: `TXN-SEED-${shortTag}-${String(i).padStart(4, '0')}`,
        accountNumber:
          method === paymentMethod.Cash ? '00000000000' : customerPhone,
        items: orderItems,
      };

      // ~15% of completed/active orders include an Add-On Order
      if (
        (orderStatus === OrderStatus.Completed ||
          orderStatus === OrderStatus.Preparing ||
          orderStatus === OrderStatus.Ready) &&
        rng() < 0.15
      ) {
        const addItem = items[Math.floor(rng() * items.length)];
        const addQty = rng() < 0.75 ? 1 : 2;
        const addPrice = Number((effectivePrice(addItem) * addQty).toFixed(2));
        seedOrder.addOn = {
          id: seedUuid(`aon:${restaurant.key}:${i}`),
          payable: addPrice,
          orderStatus:
            orderStatus === OrderStatus.Completed
              ? OrderStatus.Completed
              : OrderStatus.Preparing,
          orderTime: new Date(orderTime.getTime() + 14 * 60 * 1000),
          paymentId: seedUuid(`pay-aon:${restaurant.key}:${i}`),
          paymentStatus:
            method === paymentMethod.Cash && orderStatus !== OrderStatus.Completed
              ? PaymentStatus.Pending
              : PaymentStatus.Paid,
          paymentMethod: method,
          transectionId: `TXN-SEED-AON-${shortTag}-${String(i).padStart(4, '0')}`,
          accountNumber:
            method === paymentMethod.Cash ? '00000000000' : customerPhone,
          items: [
            {
              id: seedUuid(`aon-item:${restaurant.key}:${i}`),
              menuId: addItem.id,
              quantity: addQty,
              price: addPrice,
            },
          ],
        };
      }

      orders.push(seedOrder);
    }
  }

  return orders;
}

export interface SeedWithdrawalSpec {
  id: string;
  restaurantKey: string;
  amount: number;
  status: WithdrawalStatus;
  type: WithdrawalType;
  paymentMethod: string;
  accountNumber: string;
  rejectionReason?: string;
}

export function buildSeedWithdrawals(
  restaurants: SeedRestaurantSpec[],
): SeedWithdrawalSpec[] {
  const specs: SeedWithdrawalSpec[] = [];
  const statuses: WithdrawalStatus[] = [
    WithdrawalStatus.Pending,
    WithdrawalStatus.Approved,
    WithdrawalStatus.Approved,
    WithdrawalStatus.Rejected,
    WithdrawalStatus.Cancled,
  ];
  const methods = ['bkash', 'nagad', 'rocket', 'card'];

  for (let i = 0; i < restaurants.length; i++) {
    const rest = restaurants[i];
    for (let w = 0; w < 10; w++) {
      const status = statuses[(i + w) % statuses.length];
      const isRefund = w % 4 === 3;
      specs.push({
        id: seedUuid(`withdrawal:${rest.key}:${w}`),
        restaurantKey: rest.key,
        amount: isRefund ? 350 + w * 75 : 1500 + w * 450 + i * 200,
        status,
        type: isRefund ? WithdrawalType.Refund : WithdrawalType.Withdraw,
        paymentMethod: methods[(i + w) % methods.length],
        accountNumber: `0171120${String(i * 100 + w).padStart(4, '0')}`,
        rejectionReason:
          status === WithdrawalStatus.Rejected
            ? 'Account holder name did not match registered restaurant owner.'
            : undefined,
      });
    }
  }
  return specs;
}
