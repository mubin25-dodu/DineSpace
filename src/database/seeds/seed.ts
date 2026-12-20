import 'tsconfig-paths/register';
import * as bcrypt from 'bcrypt';
import { In, type EntityTarget, type ObjectLiteral } from 'typeorm';
import { AppDataSource } from '../data-source';
import { users } from '../../user/Entity/users.entity';
import { Category } from '../../menu/Entity/category.entity';
import { Resturant } from '../../resturant/Entity/Resturant.entity';
import { Tables } from '../../tables/Entity/Tables.entity';
import { menu } from '../../menu/Entity/menu.entity';
import { Files } from '../../files/Entity/Files.Entity';
import { RestaurantFileType } from '../../files/Enum/files.Enum';
import { Order } from '../../order/Entity/Order.entity';
import { OrderedItems } from '../../order/Entity/OrdredItems.entity';
import { AddOnOrder } from '../../order/Entity/AddOnOrder.entity';
import { Payment } from '../../payment/Entity/payment.entity';
import { PaymentStatus } from '../../payment/Enum/PaymentStatus.enum';
import { Wallet } from '../../wallet/Entity/wallet.entity';
import { WalletTransaction } from '../../wallet/Entity/WalletTransaction.entity';
import { WithdrawalRequest } from '../../wallet/Entity/WithdrawalRequest.entity';
import { WithdrawalStatus } from '../../wallet/Enum/WithdrawalStatus.enum';
import {
  SEED_ADMIN_EMAIL,
  SEED_OWNER_EMAIL,
  seedUuid,
} from './seed-ids';
import { SEED_CATEGORIES } from './data/categories.seed';
import { SEED_RESTAURANTS } from './data/restaurants.seed';
import { SEED_MENU_ITEMS } from './data/menu.seed';
import {
  SEED_TABLE_LAYOUT,
  buildSeedOrders,
  buildSeedWithdrawals,
} from './data/orders.seed';

const CHUNK_SIZE = 500;

async function batchInsertOrIgnore<T extends ObjectLiteral>(
  entity: EntityTarget<T>,
  rows: Partial<T>[],
): Promise<void> {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    await AppDataSource.createQueryBuilder()
      .insert()
      .into(entity)
      .values(chunk as never)
      .orIgnore()
      .execute();
  }
}

async function resetSeededData(): Promise<void> {
  const restaurantIds = SEED_RESTAURANTS.map((r) => r.id);
  const seededRestaurants = await AppDataSource.getRepository(Resturant).find({
    where: { id: In(restaurantIds) },
    withDeleted: true,
  });

  if (seededRestaurants.length > 0) {
    // Hard-delete seeded restaurants (cascades tables, menu, orders, wallets, files)
    await AppDataSource.createQueryBuilder()
      .delete()
      .from(Payment)
      .where(`"transectionId" LIKE 'TXN-SEED-%'`)
      .execute();

    await AppDataSource.createQueryBuilder()
      .delete()
      .from(Resturant)
      .where('id IN (:...ids)', { ids: restaurantIds })
      .execute();
  }

  console.log(
    `[seed:reset] Cleared ${seededRestaurants.length} seeded restaurants and their dependent records.`,
  );
}

async function runSeed(): Promise<void> {
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_PROD_SEED !== 'true'
  ) {
    throw new Error(
      'Refusing to seed in production. Set ALLOW_PROD_SEED=true to override.',
    );
  }

  const isReset = process.argv.includes('--reset');
  const orderCountTarget = Number(process.env.SEED_ORDER_COUNT ?? 3200);
  const startedAt = Date.now();

  await AppDataSource.initialize();
  try {
    if (isReset) {
      await resetSeededData();
    }

    const userRepo = AppDataSource.getRepository(users);

    // 1. Ensure owner (mubin9516@gmail.com) exists and set dev seed password
    const devOwnerPassword =
      process.env.SEED_OWNER_PASSWORD?.trim() || 'Mubin@11';
    const hashedOwnerPassword = await bcrypt.hash(devOwnerPassword, 10);

    let owner = await userRepo.findOne({
      where: { email: SEED_OWNER_EMAIL.toLowerCase() },
      withDeleted: true,
    });
    if (!owner) {
      owner = await userRepo.save(
        userRepo.create({
          id: seedUuid(`user:${SEED_OWNER_EMAIL}`),
          email: SEED_OWNER_EMAIL.toLowerCase(),
          password: hashedOwnerPassword,
          role: 'owner',
          authVersion: 1,
        }),
      );
      console.log(`[seed] Created owner ${SEED_OWNER_EMAIL}.`);
    } else {
      owner.password = hashedOwnerPassword;
      owner.deletedAt = undefined;
      owner = await userRepo.save(owner);
      console.log(
        `[seed] Updated dev password for existing owner ${SEED_OWNER_EMAIL} (${owner.id}).`,
      );
    }

    // 2. Ensure admin account exists for admin dashboard testing
    let admin = await userRepo.findOne({
      where: { email: SEED_ADMIN_EMAIL.toLowerCase() },
      withDeleted: true,
    });
    if (!admin) {
      const devAdminPassword =
        process.env.SEED_ADMIN_PASSWORD?.trim() || 'Admin@2026';
      const hashedPassword = await bcrypt.hash(devAdminPassword, 10);
      admin = await userRepo.save(
        userRepo.create({
          id: seedUuid(`user:${SEED_ADMIN_EMAIL}`),
          email: SEED_ADMIN_EMAIL.toLowerCase(),
          password: hashedPassword,
          role: 'admin',
          authVersion: 1,
        }),
      );
    }

    // 3. Categories
    await batchInsertOrIgnore(
      Category,
      SEED_CATEGORIES.map((name) => ({
        id: seedUuid(`category:${name}`),
        name,
      })),
    );

    // 4. Restaurants (all owned by mubin9516@gmail.com)
    await batchInsertOrIgnore(
      Resturant,
      SEED_RESTAURANTS.map((r) => ({
        id: r.id,
        resturantName: r.resturantName,
        address: r.address,
        phone: r.phone,
        resturantemail: r.resturantemail,
        opening: r.opening,
        closing: r.closing,
        isopen: r.isopen,
        isBanned: r.isBanned,
        payfirst: r.payfirst,
        ownerid: owner.id,
      })),
    );

    // Ensure ownerid stays bound to mubin9516@gmail.com if re-seeding
    await AppDataSource.createQueryBuilder()
      .update(Resturant)
      .set({ ownerid: owner.id })
      .where('id IN (:...ids)', { ids: SEED_RESTAURANTS.map((r) => r.id) })
      .execute();

    // 5. Restaurant media files (logo, cover, gallery) + link logoFileId / coverFileId
    const restaurantFiles: Partial<Files>[] = [];
    for (const r of SEED_RESTAURANTS) {
      const logoId = seedUuid(`file:logo:${r.key}`);
      const coverId = seedUuid(`file:cover:${r.key}`);
      restaurantFiles.push(
        {
          id: logoId,
          FileName: `${r.key}-logo.webp`,
          OriginalName: `${r.key}-logo.webp`,
          Path: r.logoUrl,
          Size: 48200,
          UploadedByUserId: owner.id,
          RestaurantId: r.id,
          restaurantFileType: RestaurantFileType.Logo,
          resourceType: 'image',
          format: 'webp',
          width: 400,
          height: 400,
          storageProvider: 'external',
        },
        {
          id: coverId,
          FileName: `${r.key}-cover.webp`,
          OriginalName: `${r.key}-cover.webp`,
          Path: r.coverUrl,
          Size: 164000,
          UploadedByUserId: owner.id,
          RestaurantId: r.id,
          restaurantFileType: RestaurantFileType.Cover,
          resourceType: 'image',
          format: 'webp',
          width: 1400,
          height: 788,
          storageProvider: 'external',
        },
      );

      r.galleryUrls.forEach((url, gIdx) => {
        restaurantFiles.push({
          id: seedUuid(`file:gallery:${r.key}:${gIdx}`),
          FileName: `${r.key}-gallery-${gIdx + 1}.webp`,
          OriginalName: `${r.key}-gallery-${gIdx + 1}.webp`,
          Path: url,
          Size: 112000,
          UploadedByUserId: owner.id,
          RestaurantId: r.id,
          restaurantFileType: RestaurantFileType.Gallery,
          resourceType: 'image',
          format: 'webp',
          width: 1000,
          height: 667,
          storageProvider: 'external',
        });
      });
    }
    await batchInsertOrIgnore(Files, restaurantFiles);

    for (const r of SEED_RESTAURANTS) {
      await AppDataSource.getRepository(Resturant).update(
        { id: r.id },
        {
          logoFileId: seedUuid(`file:logo:${r.key}`),
          coverFileId: seedUuid(`file:cover:${r.key}`),
        },
      );
    }

    // 6. Tables (12 per restaurant = 96 tables)
    const tableRows: Partial<Tables>[] = SEED_RESTAURANTS.flatMap((r) =>
      SEED_TABLE_LAYOUT.map((layout) => ({
        id: seedUuid(`table:${r.key}:${layout.tableno}`),
        tableno: layout.tableno,
        seatCapacity: layout.seatCapacity,
        status: layout.status,
        resturantid: r.id,
      })),
    );
    await batchInsertOrIgnore(Tables, tableRows);

    // 7. Menu items + Menu food photos
    const restaurantIdByKey = new Map(
      SEED_RESTAURANTS.map((r) => [r.key, r.id]),
    );
    const menuRows: Partial<menu>[] = SEED_MENU_ITEMS.map((item) => ({
      id: item.id,
      resturentId: restaurantIdByKey.get(item.restaurantKey)!,
      itemName: item.itemName,
      price: item.price,
      discountPrice: item.discountPrice,
      description: item.description,
      catagory: item.catagory,
      isAvailable: item.isAvailable,
    }));
    await batchInsertOrIgnore(menu, menuRows);

    const menuFileRows: Partial<Files>[] = SEED_MENU_ITEMS.map((item) => ({
      id: seedUuid(`file:menu:${item.id}`),
      FileName: `${item.id.slice(0, 8)}.webp`,
      OriginalName: `${item.itemName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.webp`,
      Path: item.imageUrl,
      Size: 89500,
      UploadedByUserId: owner.id,
      MenuId: item.id,
      resourceType: 'image',
      format: 'webp',
      width: 800,
      height: 600,
      storageProvider: 'external',
    }));
    await batchInsertOrIgnore(Files, menuFileRows);

    // 8. Wallets (1 per restaurant)
    const walletIdByRestaurantId = new Map<string, string>();
    const walletRows: Partial<Wallet>[] = SEED_RESTAURANTS.map((r) => {
      const walletId = seedUuid(`wallet:${r.key}`);
      walletIdByRestaurantId.set(r.id, walletId);
      return {
        id: walletId,
        restaurantId: r.id,
        balance: 0,
      };
    });
    await batchInsertOrIgnore(Wallet, walletRows);

    // 9. Generate 3,200+ Orders, ~7,200+ OrderedItems, ~480+ AddOnOrders, ~3,680+ Payments
    const generatedOrders = buildSeedOrders(
      SEED_RESTAURANTS,
      SEED_MENU_ITEMS,
      orderCountTarget,
    );

    const orderRows: Partial<Order>[] = [];
    const addOnRows: Partial<AddOnOrder>[] = [];
    const orderedItemRows: Partial<OrderedItems>[] = [];
    const paymentRows: Partial<Payment>[] = [];
    const walletTxRows: Partial<WalletTransaction>[] = [];
    const walletCredits = new Map<string, number>();

    for (const ord of generatedOrders) {
      const walletId = walletIdByRestaurantId.get(ord.restaurantId)!;
      const isPaid = ord.paymentStatus === PaymentStatus.Paid;

      orderRows.push({
        id: ord.orderId,
        tableId: ord.tableId,
        payable: ord.payable,
        discount: ord.discount,
        OrderStatus: ord.orderStatus,
        OrderTime: ord.orderTime,
        DeliveryTime: ord.deliveryTime ?? undefined,
        customerName: ord.customerName,
        customerPhone: ord.customerPhone as unknown as number,
        customerEmail: ord.customerEmail,
      });

      for (const line of ord.items) {
        orderedItemRows.push({
          id: line.id,
          orderId: ord.orderId,
          itemId: line.menuId,
          quantity: line.quantity,
          price: line.price,
          createdAt: ord.orderTime,
          updatedAt: ord.orderTime,
        });
      }

      paymentRows.push({
        id: ord.paymentId,
        status: ord.paymentStatus,
        paymentMethode: ord.paymentMethod,
        transectionId: ord.transectionId,
        acountNumber: ord.accountNumber,
        amount: ord.payable,
        orderId: ord.orderId,
        walletId: isPaid ? walletId : undefined,
        createdat: ord.orderTime,
      });

      if (isPaid) {
        walletTxRows.push({
          id: seedUuid(`wtx:${ord.paymentId}`),
          walletId,
          paymentId: ord.paymentId,
          amount: ord.payable,
          createdAt: ord.orderTime,
        });
        walletCredits.set(
          walletId,
          (walletCredits.get(walletId) ?? 0) + ord.payable,
        );
      }

      if (ord.addOn) {
        const addOnPaid = ord.addOn.paymentStatus === PaymentStatus.Paid;
        addOnRows.push({
          id: ord.addOn.id,
          orderId: ord.orderId,
          payable: ord.addOn.payable,
          discount: 0,
          OrderStatus: ord.addOn.orderStatus,
          OrderTime: ord.addOn.orderTime,
        });

        for (const aLine of ord.addOn.items) {
          orderedItemRows.push({
            id: aLine.id,
            addOnOrderId: ord.addOn.id,
            itemId: aLine.menuId,
            quantity: aLine.quantity,
            price: aLine.price,
            createdAt: ord.addOn.orderTime,
            updatedAt: ord.addOn.orderTime,
          });
        }

        paymentRows.push({
          id: ord.addOn.paymentId,
          status: ord.addOn.paymentStatus,
          paymentMethode: ord.addOn.paymentMethod,
          transectionId: ord.addOn.transectionId,
          acountNumber: ord.addOn.accountNumber,
          amount: ord.addOn.payable,
          addOnOrderId: ord.addOn.id,
          walletId: addOnPaid ? walletId : undefined,
          createdat: ord.addOn.orderTime,
        });

        if (addOnPaid) {
          walletTxRows.push({
            id: seedUuid(`wtx:${ord.addOn.paymentId}`),
            walletId,
            paymentId: ord.addOn.paymentId,
            amount: ord.addOn.payable,
            createdAt: ord.addOn.orderTime,
          });
          walletCredits.set(
            walletId,
            (walletCredits.get(walletId) ?? 0) + ord.addOn.payable,
          );
        }
      }
    }

    await batchInsertOrIgnore(Order, orderRows);
    await batchInsertOrIgnore(AddOnOrder, addOnRows);
    await batchInsertOrIgnore(OrderedItems, orderedItemRows);
    await batchInsertOrIgnore(Payment, paymentRows);
    await batchInsertOrIgnore(WalletTransaction, walletTxRows);

    // 10. Withdrawal requests + reconcile wallet balances
    const withdrawalSpecs = buildSeedWithdrawals(SEED_RESTAURANTS);
    const approvedDebits = new Map<string, number>();
    const withdrawalRows: Partial<WithdrawalRequest>[] = withdrawalSpecs.map(
      (w) => {
        const restId = restaurantIdByKey.get(w.restaurantKey)!;
        const walletId = walletIdByRestaurantId.get(restId)!;
        if (w.status === WithdrawalStatus.Approved) {
          approvedDebits.set(
            walletId,
            (approvedDebits.get(walletId) ?? 0) + w.amount,
          );
        }
        return {
          id: w.id,
          walletId,
          amount: w.amount,
          status: w.status,
          type: w.type,
          paymentMethod: w.paymentMethod,
          accountNumber: w.accountNumber,
          processedAt:
            w.status === WithdrawalStatus.Pending ? undefined : new Date(),
          rejectionReason: w.rejectionReason,
        };
      },
    );
    await batchInsertOrIgnore(WithdrawalRequest, withdrawalRows);

    for (const r of SEED_RESTAURANTS) {
      const walletId = walletIdByRestaurantId.get(r.id)!;
      const credits = walletCredits.get(walletId) ?? 0;
      const debits = approvedDebits.get(walletId) ?? 0;
      const netBalance = Math.max(0, Number((credits - debits).toFixed(2)));
      await AppDataSource.getRepository(Wallet).update(
        { id: walletId },
        { balance: netBalance },
      );
    }

    const totalRows =
      SEED_CATEGORIES.length +
      2 +
      SEED_RESTAURANTS.length +
      restaurantFiles.length +
      menuFileRows.length +
      tableRows.length +
      menuRows.length +
      walletRows.length +
      orderRows.length +
      addOnRows.length +
      orderedItemRows.length +
      paymentRows.length +
      walletTxRows.length +
      withdrawalRows.length;

    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
    console.log(`\n[seed] Done in ${elapsedSec}s — ${totalRows.toLocaleString()} total seeded rows:`);
    console.log(`  Owner:              ${owner.email} (owns all ${SEED_RESTAURANTS.length} seeded restaurants)`);
    console.log(`  Admin:              ${admin.email}`);
    console.log(`  Categories:         ${SEED_CATEGORIES.length}`);
    console.log(`  Restaurants:        ${SEED_RESTAURANTS.length}`);
    console.log(`  Tables:             ${tableRows.length}`);
    console.log(`  Menu items:         ${menuRows.length}`);
    console.log(`  Media files:        ${restaurantFiles.length + menuFileRows.length}`);
    console.log(`  Orders:             ${orderRows.length}`);
    console.log(`  Add-on orders:      ${addOnRows.length}`);
    console.log(`  Ordered items:      ${orderedItemRows.length}`);
    console.log(`  Payments:           ${paymentRows.length}`);
    console.log(`  Wallet txns:        ${walletTxRows.length}`);
    console.log(`  Withdrawals:        ${withdrawalRows.length}`);
  } finally {
    await AppDataSource.destroy();
  }
}

runSeed().catch((error) => {
  console.error('[seed] Failed:', error);
  process.exit(1);
});
