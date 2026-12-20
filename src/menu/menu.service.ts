import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { menu } from './Entity/menu.entity';
import { Category } from './Entity/category.entity';
import { In, Repository } from 'typeorm';
import { Result } from 'src/SharedServices/Result';
import { MenuDto } from './Dto/menu.Dto';

@Injectable()
export class MenuService {
  constructor(
    @InjectRepository(menu) private readonly menurepo: Repository<menu>,
    @InjectRepository(Category)
    private readonly categoryrepo: Repository<Category>,
  ) {}

  async createMenu(menuItems: MenuDto[], user: any): Promise<Result<menu[]>> {
    const result = new Result<menu[]>();
    const checkids = menuItems.some((e) => e.id !== undefined);
    if (checkids) {
      result.Message = 'can not provide ids when creating a menu';
      result.Success = false;
      return result;
    }

    const DuplicateResturent = await this.checkdupes(
      menuItems.map((e) => e.resturentId),
    );
    if (DuplicateResturent > 1) {
      result.Message = 'ambiguous resturent id found';
      result.Success = false;
      return result;
    }

    const searchResturent = await this.menurepo.manager
      .getRepository('Resturant')
      .findOne({
        where: { id: menuItems[0].resturentId, ownerid: user.userId },
      });
    if (!searchResturent) {
      result.Message = 'Not a valid owner';
      result.Success = false;
      return result;
    }

    const itemNames = menuItems.map((item) =>
      item.itemName.trim().toLowerCase(),
    );
    if ((await this.checkdupes(itemNames)) !== itemNames.length) {
      result.Message = 'Duplicate item name';
      result.Success = false;
      return result;
    }

    const existingItem = await this.menurepo.findOne({
      where: {
        resturentId: menuItems[0].resturentId,
        itemName: In(menuItems.map((item) => item.itemName)),
      },
    });
    if (existingItem) {
      result.Message = 'Item with same name on the menu already exist';
      result.Success = false;
      return result;
    }

    const priceError = this.normalizeAndValidatePricing(menuItems);
    if (priceError) {
      result.Message = priceError;
      result.Success = false;
      return result;
    }

    result.Data = await this.menurepo.save(menuItems);
    result.Message = 'Success';
    return result;
  }

  async updateMenu(menuItems: MenuDto[], user: any): Promise<Result<menu[]>> {
    const result = new Result<menu[]>();
    const checkids = menuItems.some((e) => e.id === undefined);
    if (checkids) {
      result.Message = 'menu id missing';
      result.Success = false;
      return result;
    }

    const DuplicateResturent = await this.checkdupes(
      menuItems.map((e) => e.resturentId),
    );
    if (DuplicateResturent > 1) {
      result.Message = 'ambiguous resturent id found';
      result.Success = false;
      return result;
    }

    const searchResturent = await this.menurepo.manager
      .getRepository('Resturant')
      .findOne({
        where: { id: menuItems[0].resturentId, ownerid: user.userId },
      });
    if (!searchResturent) {
      result.Message = 'Not a valid owner';
      result.Success = false;
      return result;
    }

    const ids = menuItems.map((e) => e.id);
    const chekids = await this.menurepo.find({ where: { id: In(ids) } });
    if (ids.length !== chekids.length) {
      result.Success = false;
      result.Message = 'One or more menu ids do not exist';
      return result;
    }

    const priceError = this.normalizeAndValidatePricing(menuItems);
    if (priceError) {
      result.Message = priceError;
      result.Success = false;
      return result;
    }

    result.Data = await this.menurepo.save(menuItems);
    result.Message = 'Success';
    return result;
  }

  private normalizeAndValidatePricing(items: MenuDto[]): string | null {
    for (const item of items) {
      const originalPrice = Number(item.price);
      if (!Number.isFinite(originalPrice) || originalPrice < 1) {
        return `Original price for "${item.itemName}" must be at least 1`;
      }

      if (item.discountPrice === undefined || item.discountPrice === null) {
        item.discountPrice = null;
        continue;
      }

      const discountPrice = Number(item.discountPrice);
      if (!Number.isFinite(discountPrice) || discountPrice < 1) {
        return `Discount price for "${item.itemName}" must be at least 1`;
      }
      if (discountPrice >= originalPrice) {
        return `Discount price for "${item.itemName}" must be less than the original price`;
      }
      item.discountPrice = discountPrice;
    }
    return null;
  }

  async deleteitem(id: string, user: any): Promise<Result<menu>> {
    const result = new Result<menu>();
    const getitem = await this.menurepo.findOne({ where: { id } });
    if (getitem == null) {
      result.Message = 'Item not found';
      result.Success = false;
      return result;
    }
    const chekowner = await this.menurepo.manager
      .getRepository('Resturant')
      .findOne({
        where: { id: getitem.resturentId, ownerid: user.userId },
      });
    if (!chekowner) {
      result.Message = 'Not a valid owner';
      result.Success = false;
      return result;
    }
    result.Data = await this.menurepo.softRemove(getitem);
    result.Message = 'Success';
    return result;
  }

  async getall(id: string): Promise<Result<menu[]>> {
    const result = new Result<menu[]>();
    const getitem = await this.menurepo.find({
      where: { resturentId: id },
      relations: { images: true },
    });
    if (getitem == null) {
      result.Message = 'No Items found';
      result.Success = false;
      return result;
    }
    result.Data = getitem;
    result.Message = `${getitem.length} items Found`;
    return result;
  }

  async getMenuItemById(id: string, user: any): Promise<Result<menu>> {
    const result = new Result<menu>();
    const getitem = await this.menurepo.findOne({
      where: { id },
      relations: { images: true },
    });
    if (getitem == null) {
      result.Message = 'Item not found';
      result.Success = false;
      return result;
    }

    const restaurant = await this.menurepo.manager
      .getRepository('Resturant')
      .findOne({
        where: { id: getitem.resturentId, ownerid: user.userId },
      });
    if (!restaurant) {
      result.Message = 'You are not the owner of this item';
      result.Success = false;
      return result;
    }

    result.Data = getitem;
    result.Message = 'Success';
    return result;
  }

  async getCategories(): Promise<Result<string[]>> {
    const result = new Result<string[]>();
    const categories = (
      await this.categoryrepo.find({ order: { name: 'ASC' } })
    ).map((category) => category.name);

    result.Data = categories;
    result.Message = `${categories.length} categories found`;
    return result;
  }

  async Isavailable(id: string, user: any): Promise<Result<menu>> {
    const result = new Result<menu>();
    const getitem = await this.menurepo.findOne({ where: { id } });
    if (getitem == null) {
      result.Message = 'Item not found';
      result.Success = false;
      return result;
    }
    const chekowner = await this.menurepo.manager
      .getRepository('Resturant')
      .findOne({
        where: { id: getitem.resturentId, ownerid: user.userId },
      });
    if (!chekowner) {
      result.Message = 'Not a valid owner';
      result.Success = false;
      return result;
    }
    getitem.isAvailable = !getitem.isAvailable;
    result.Data = await this.menurepo.save(getitem);
    result.Message = 'Success';
    return result;
  }

  async getbyid(id: string): Promise<Result<menu>> {
    const result = new Result<menu>();
    const getitem = await this.menurepo.findOne({
      where: { id },
      relations: { resturent: true },
    });
    if (getitem == null) {
      result.Message = 'Item not found';
      result.Success = false;
      return result;
    }
    result.Data = getitem;
    result.Message = 'Success';
    return result;
  }

  async checkdupes(data: any[]): Promise<number> {
    return new Set(data).size;
  }
}
