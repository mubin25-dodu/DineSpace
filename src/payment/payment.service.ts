import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Payment } from './Entity/payment.entity';
import { Between, Repository } from 'typeorm';
import { Result } from 'src/SharedServices/Result';
import { PaymentDto } from './Dto/payment.dto';
import { FakePaymentDto } from './Dto/fake-payment.dto';
import { partialPaymentDto } from './Dto/partialpayment.Dto';
import { PaymentStatus } from './Enum/PaymentStatus.enum';
import { paymentMethod } from './Enum/PaymentMethode.enum';
import { randomUUID } from 'crypto';

@Injectable()
export class PaymentService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentrepo: Repository<Payment>,
  ) {}

  async createPayment(data: PaymentDto): Promise<Result<Payment>> {
    const result = new Result<Payment>();
    result.Data = await this.paymentrepo.save(data);
    result.Message = 'Payment created';
    return result;
  }

  async updateinfo(
    data: partialPaymentDto,
    user: any,
  ): Promise<Result<Payment>> {
    const result = new Result<Payment>();
    if (data.id === undefined) {
      result.Message = 'Missing id Required';
      result.Success = false;
      return result;
    }
    const getpayment = await this.paymentrepo.findOne({
      where: { id: data.id },
      relations: {
        order: {
          table: { resturant: true },
        },
      },
    });
    if (getpayment == null) {
      result.Message = 'the payment id could not be found';
      result.Success = false;
      return result;
    }
    if (
      getpayment.order?.table?.resturant.ownerid !== user.userId &&
      user.role !== 'admin'
    ) {
      result.Message = 'you do not have permission to perform this task';
      result.Success = false;
      return result;
    }
    result.Data = await this.paymentrepo.save(data);
    result.Message = 'Payment updated';
    return result;
  }

  async getallByResturent(
    resturentId: string,
    user: any,
  ): Promise<Result<Payment[]>> {
    const result = new Result<Payment[]>();
    if (user.role !== 'admin') {
      const getpayment = await this.paymentrepo.find({
        where: { order: { table: { resturantid: resturentId } } },
      });
      result.Data = getpayment;
      result.Message = `${getpayment.length} payment history found`;
      return result;
    }

    const getpayment = await this.paymentrepo.find({
      where: {
        order: {
          table: {
            resturantid: resturentId,
            resturant: { ownerid: user.userId },
          },
        },
      },
    });
    if (getpayment == null) {
      result.Message = 'the Resturent not found';
      result.Success = false;
      return result;
    }
    result.Data = getpayment;
    result.Message = `${getpayment.length} payment history found`;
    return result;
  }

  async getTodaysTransactions(
    resturentId: string,
    user: any,
  ): Promise<Result<Payment[]>> {
    const result = new Result<Payment[]>();
    const qb = this.paymentrepo
      .createQueryBuilder('payment')
      .leftJoin('payment.order', 'ord')
      .leftJoin('ord.table', 'ordTable')
      .leftJoin('ordTable.resturant', 'ordRest')
      .leftJoin('payment.addOnOrder', 'addOn')
      .leftJoin('addOn.order', 'parentOrd')
      .leftJoin('parentOrd.table', 'addOnTable')
      .leftJoin('addOnTable.resturant', 'addOnRest')
      .where(
        `payment.createdat >= DATE_TRUNC('day', NOW() AT TIME ZONE 'Asia/Dhaka') AND payment.createdat < DATE_TRUNC('day', NOW() AT TIME ZONE 'Asia/Dhaka') + INTERVAL '1 day'`,
      );

    if (user.role === 'admin') {
      qb.andWhere(
        '(ordTable.resturantid = :resturentId OR addOnTable.resturantid = :resturentId)',
        { resturentId },
      );
    } else {
      qb.andWhere(
        '((ordTable.resturantid = :resturentId AND ordRest.ownerid = :ownerId) OR (addOnTable.resturantid = :resturentId AND addOnRest.ownerid = :ownerId))',
        { resturentId, ownerId: user.userId },
      );
    }

    const payments = await qb.orderBy('payment.createdat', 'DESC').getMany();

    result.Data = payments;
    result.Message = `${payments.length} transactions found today`;
    return result;
  }

  async getMonthlyPayments(
    resturentId: string,
    month: string,
    year: string,
    user: any,
  ): Promise<Result<Payment[]>> {
    const result = new Result<Payment[]>();
    const monthNumber = Number(month);
    const yearNumber = Number(year);

    if (
      !Number.isInteger(monthNumber) ||
      monthNumber < 1 ||
      monthNumber > 12 ||
      !Number.isInteger(yearNumber) ||
      yearNumber < 1
    ) {
      result.Success = false;
      result.Message =
        'Month must be between 1 and 12 and year must be a positive integer';
      return result;
    }

    const startDate = new Date(yearNumber, monthNumber - 1, 1);
    const endDate = new Date(yearNumber, monthNumber, 1);
    const restaurantWhere =
      user.role === 'admin'
        ? { resturantid: resturentId }
        : { resturantid: resturentId, resturant: { ownerid: user.userId } };
    const payments = await this.paymentrepo.find({
      where: {
        createdat: Between(startDate, endDate),
        order: { table: restaurantWhere },
      },
      order: { createdat: 'ASC' },
    });

    result.Data = payments;
    result.Message = `${payments.length} payment history found`;
    return result;
  }

  async makepayment(data: PaymentDto): Promise<Result<Payment>> {
    const result = new Result<Payment>();
    const amount = Number(data?.amount);

    if (!data || !Number.isFinite(amount) || amount <= 0) {
      result.Success = false;
      result.Message =
        'Invalid payment amount. Payment amount must be a positive number.';
      return result;
    }

    if (data.paymentMethode === paymentMethod.Cash) {
      result.Success = false;
      result.Message = 'Fake payment gateway does not process cash payments.';
      return result;
    }

    if (Math.random() < 0.1) {
      result.Success = false;
      result.Message = 'Demo Transection failed';
      return result;
    }

    const fakepayment = new Payment();
    fakepayment.transectionId = `Fake-${randomUUID()}`;
    fakepayment.status = PaymentStatus.Paid;
    fakepayment.paymentMethode = data.paymentMethode;
    fakepayment.orderId = data.orderId;
    fakepayment.amount = Number(amount.toFixed(2));
    result.Data = fakepayment;
    result.Message = 'Payment processed';
    return result;
  }

  async processFakePayment(data: FakePaymentDto): Promise<Result<Payment>> {
    if (!data.transectionId) {
      return {
        Success: false,
        Message: 'Payment intent transaction ID is required',
      };
    }
    const payment = await this.paymentrepo.findOne({
      where: { transectionId: data.transectionId },
    });
    if (!payment) {
      return { Success: false, Message: 'Payment intent was not found' };
    }
    if (payment.status !== PaymentStatus.Pending) {
      return { Success: false, Message: 'Payment intent is not pending' };
    }
    if (
      payment.paymentMethode !== data.paymentMethode ||
      Number(payment.amount) !== Number(data.amount)
    ) {
      return {
        Success: false,
        Message: 'Payment intent details do not match',
      };
    }
    if (!data.acountNumber?.trim()) {
      return { Success: false, Message: 'Account or card number is required' };
    }
    if (Math.random() < 0.1) {
      return { Success: false, Message: 'Demo transaction failed' };
    }
    payment.acountNumber = data.acountNumber.trim();
    payment.status = PaymentStatus.Paid;
    return {
      Success: true,
      Data: await this.paymentrepo.save(payment),
      Message: 'Fake payment processed',
    };
  }

  async createPaymentIntent(data: PaymentDto): Promise<Result<Payment>> {
    const result = new Result<Payment>();
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      result.Success = false;
      result.Message = 'Payment amount must be a positive number';
      return result;
    }
    if (data.paymentMethode === paymentMethod.Cash) {
      result.Success = false;
      result.Message = 'Cash payments do not use the fake gateway';
      return result;
    }
    const payment = new Payment();
    payment.transectionId = `Fake-${randomUUID()}`;
    payment.status = PaymentStatus.Pending;
    payment.paymentMethode = data.paymentMethode;
    payment.amount = Number(amount.toFixed(2));
    result.Data = await this.paymentrepo.save(payment);
    result.Message = 'Payment intent created';
    return result;
  }

  async findSuccessfulTransaction(
    transectionId: string,
  ): Promise<Payment | null> {
    return this.paymentrepo.findOne({
      where: {
        transectionId,
        status: PaymentStatus.Paid,
      },
    });
  }

  async updatePayment(data: Payment): Promise<Payment> {
    return this.paymentrepo.save(data);
  }
}
