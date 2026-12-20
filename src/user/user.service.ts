import { Injectable, Inject, forwardRef } from '@nestjs/common';
import { Result } from 'src/SharedServices/Result';
import { Repository } from 'typeorm';
import { UserDto } from './DTO/User.DTO';
import { InjectRepository } from '@nestjs/typeorm';
import { users } from './Entity/users.entity';
import { PartialUserDto } from './DTO/partialUser.dto';
import * as bcrypt from 'bcrypt';
import { VerificationRequestService } from 'src/verification-request/verification-request.service';
import { VerificationType } from 'src/verification-request/Enum/verification-type.enum';
import { updatePassDto } from './DTO/updatepass.dto';

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(users) private readonly userrepo: Repository<users>,
    @Inject(forwardRef(() => VerificationRequestService))
    private readonly Verificationservice: VerificationRequestService,
  ) {}

  async adduser(user: UserDto): Promise<Result<UserDto>> {
    const result = new Result<UserDto>();
    user.email = user.email.toLowerCase();
    if ((await this.FIndbyemail(user.email)).Success) {
      result.Message = 'User with this email already exists';
      result.Success = false;
      return result;
    }
    user.role = 'owner';
    const create = await this.userrepo.save(user);
    if (create) {
      result.Data = create;
      result.Message = 'User created';
      return result;
    }
    result.Success = false;
    return result;
  }

  async FIndbyemail(email: string): Promise<Result<users>> {
    const result = new Result<users>();
    email = email.toLowerCase();
    const getuser = await this.userrepo.findOne({
      where: { email },
      relations: { resturants: true },
    });
    if (getuser) {
      result.Data = getuser;
      return result;
    }
    result.Message = 'User not found';
    result.Success = false;
    return result;
  }

  async FIndbyid(id: string): Promise<Result<users>> {
    const result = new Result<users>();
    const getuser = await this.userrepo.findOne({
      where: { id },
      relations: { resturants: true },
    });
    if (getuser) {
      result.Data = getuser;
      return result;
    }
    result.Message = 'User not found';
    result.Success = false;
    return result;
  }

  async UpdateEmail(
    user: any,
    updateuser: PartialUserDto,
  ): Promise<Result<PartialUserDto>> {
    const result = new Result<PartialUserDto>();
    if (updateuser.email == undefined || updateuser.email == null) {
      result.Message = 'Enter an Email';
      result.Success = false;
      return result;
    }
    updateuser.email = updateuser.email.toLowerCase();
    const check = await this.FIndbyemail(updateuser.email);
    if (check.Success) {
      result.Message = 'Email Already in use';
      result.Success = false;
      return result;
    }

    const finduser = await this.userrepo.findOne({
      where: { id: user.userId },
    });
    if (!finduser) {
      result.Message = 'user not found';
      result.Success = false;
      return result;
    }
    if (updateuser.password == undefined || updateuser.password == null) {
      result.Message = 'Password is required to update email';
      result.Success = false;
      return result;
    }
    const compare = await bcrypt.compare(
      updateuser.password,
      finduser.password,
    );

    if (!compare) {
      result.Message = 'Wrong Password';
      result.Success = false;
      return result;
    }

    const obj = {
      userId: String(user.userId),
      type: VerificationType.EMAIL_CHANGE,
      targetValue: String(updateuser.email),
      currentemail: user.email,
      attempts: 0,
    };
    const create = await this.Verificationservice.createvarification(obj);
    if (create) {
      result.Message =
        'A mail has been sent to you click confirm to change the mail';
      return result;
    }
    result.Message = 'User Not found';
    result.Success = false;
    return result;
  }

  async UpdatePassword(
    passwords: updatePassDto,
    user: any,
  ): Promise<Result<PartialUserDto>> {
    const result = new Result<PartialUserDto>();
    if (passwords.confirmPassword !== passwords.newPassword) {
      result.Message = "Password and confirm password dosen't match";
      result.Success = false;
      return result;
    }

    const getuser = await this.userrepo.findOne({ where: { id: user.userId } });
    if (getuser == null) {
      result.Message = 'User not found';
      result.Success = false;
      return result;
    }
    const match = await bcrypt.compare(
      passwords.currentPassword,
      getuser.password,
    );
    if (!match) {
      result.Message = 'Wrong password';
      result.Success = false;
      return result;
    }

    const hashpassword = await bcrypt.hash(passwords.confirmPassword, 10);
    getuser.password = hashpassword;

    await this.userrepo.save(getuser);
    result.Message = 'password updated';
    return result;
  }

  async resetPassword(
    password: string,
    uid: string,
  ): Promise<Result<PartialUserDto>> {
    const result = new Result<PartialUserDto>();
    const getuser = await this.userrepo.findOne({ where: { id: uid } });
    if (getuser == null) {
      result.Message = 'User not found';
      result.Success = false;
      return result;
    }
    const hashpassword = await bcrypt.hash(password, 10);
    getuser.password = hashpassword;

    await this.userrepo.save(getuser);
    result.Message = 'password updated';
    return result;
  }

  async Updatemail(id: string, email: string): Promise<Result<users | null>> {
    const result = new Result<users | null>();
    email = email.toLowerCase();
    const find = await this.userrepo.findOne({ where: { id } });
    if (!find) {
      result.Message = 'User not found';
      result.Success = false;
      return result;
    }
    find.email = email;
    result.Message = 'email updated';
    result.Data = await this.userrepo.save(find);
    return result;
  }

  async deleteuser(user: any): Promise<Result<null>> {
    const result = new Result<null>();
    const deleteuser = await this.userrepo.softDelete(user.userId);
    if (deleteuser) {
      result.Message = 'user deleted';
      return result;
    }
    result.Message = 'User not found';
    result.Success = false;
    return result;
  }
}
