import { BadRequestException, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { loginPartialDto } from './DTO/PartialLogin.dto';
import { Result } from 'src/SharedServices/Result';
import { randomUUID } from 'crypto';
import { RegistrationDto } from './DTO/Registration.Dto';
import { UserService } from 'src/user/user.service';
import { ResturantService } from 'src/resturant/resturant.service';
import { loginDto } from './DTO/Login.Dto';
import { InjectRepository } from '@nestjs/typeorm';
import { varification } from './Entity/verification.entity';
import { MailService } from 'src/mail/mail.service';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';
import { emit } from 'process';
import { users } from 'src/user/Entity/users.entity';
import { VerificationRequestService } from 'src/verification-request/verification-request.service';
import { VerificationType } from 'src/verification-request/Enum/verification-type.enum';

@Injectable()
export class AuthService {
    constructor( @InjectRepository(varification) private readonly varRepo:Repository<varification> , private jwt:JwtService 
    ,private readonly mailservice:MailService , private userService: UserService , private ResturantService:ResturantService , private readonly verificationRequestService: VerificationRequestService){}

    async mailverification(data:loginPartialDto) : Promise<Result<loginPartialDto>>{

        const result = new Result<loginPartialDto>
        try{
                if(!data.email){
                    result.Success = false;
                    result.Message = 'Email is required';
                    result.Data = data;
                    return result;
                }
                data.email = data.email.toLowerCase();
                if((await this.userService.FIndbyemail(data.email)).Success){
                    result.Message = "the email is already registred as a user"
                    result.Success = false;
                    return result;
                }
                if((await this.ResturantService.Findbyemail(data.email)).Success){
                    result.Message = "the email is already registred as a resturent"
                    result.Success = false;
                    return result;
                } 
                const check = await this.varRepo.findOne({where:{email:data.email}});
                let create;

                if(check!==null){
                    const cooldownUntil = new Date(check.sendAt).getTime() + 60 * 60 * 1000;
                    if(Date.now() < cooldownUntil){
                        result.Success = false;
                        result.Message = 'Please wait 1 hour before requesting again';
                        result.Data = data;
                        return result;
                    }

                    check.uid = randomUUID();
                    check.sendAt = new Date();
                    create = await this.varRepo.save(check);
                } else {
                    create = await this.varRepo.save({
                        email: data.email,
                        uid: randomUUID(),
                        sendAt: new Date(),
                    });
                }

                if(create){
                    const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
                    const verificationLink = `${frontendUrl}/registration/${create.uid}`;
                    const obj = {
                            recipients:[data.email],
                            subject:"Verify Your Mail For DiseSpace",
                            html:`
                                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #222; padding: 24px; background-color: #f6f7fb;">
                                    <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; padding: 32px; border: 1px solid #e5e7eb;">
                                        <h2 style="margin-top: 0; color: #111827;">Verify your email address</h2>
                                        <p>Thank you for requesting registration for DineSpace.</p>
                                        <p>Click the button below to continue your registration:</p>
                                        <p style="margin: 32px 0;">
                                            <a href="${verificationLink}" style="display: inline-block; background-color: #111827; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">Click here to register</a>
                                        </p>
                                        ${verificationLink}
                                        <p>If you have not requested this, just ignore this email.</p>
                                    </div>
                                </div>
                            `,
                            text:[
                                `Click here to register: ${verificationLink}`,
                                'If you have not requested this, just ignore this email.'
                            ],
                    }
                    await this.mailservice.sendmail(obj);
                   result.Message="mail send...";
                    result.Data = data;
                    return result;
                }
                    result.Message="Could'nt send mail try again";
                    result.Data = data;
                    result.Success = false;
                    return result;
        }catch(e){
            result.Success = false;
            result.Data = data;
            result.Message = String(e);
        }
        return result;
    }

    async register( uid:string , data:RegistrationDto):Promise<Result<RegistrationDto>>{
        const result = new Result<RegistrationDto>;
        try{
            data.email = data.email.toLowerCase();
            data.resturantemail = data.resturantemail.toLowerCase();
            const checkuid = await this.varRepo.findOne({where:{uid:uid , email:data.email}});
            if(checkuid != null){
                const hashpassword = await bcrypt.hash(data.password , 10);
                data.password = hashpassword;
                
                const adduser = await this.userService.adduser(data);
                if(adduser.Success){
                   await this.varRepo.remove(checkuid);
                    data.ownerid = adduser.Data!.id || '';
                    const resturant = await this.ResturantService.addresturant(data);
                    if(resturant.Success){
                        result.Data = data;
                        result.Message = "User and resturant Registered";
                        return result;
                    }
                    result.Success = false;
                    result.Message = "User Created Succesfully But Could Not Create the resturant , Resturent Email already in use or Phone number already in use";
                    result.Data = data;
                    return result;
                }
                    result.Success = false;
                    result.Message = adduser.Message;
                    result.Data = data;
                    return result;
            }else{
                result.Success= false;
                result.Message = "Register Your email First or enter the right email"
                result.Data = data;
            }
            return result;
        }catch(e){
            result.Success = false;
            result.Data = data;
            result.Message = String(e);
        }
        return result;
    }

    async login(data:loginDto): Promise<string | Result<loginDto | Omit<users, 'password' | 'resturants'>>> {
        const result = new Result<loginDto | Omit<users, 'password' | 'resturants'>> 
        try{
           data.email = data.email.toLowerCase();
           const getuser = await this.userService.FIndbyemail(data.email);
                if(getuser.Success){
                    const storedHash = getuser.Data?.password;
                    if(!storedHash){
                        result.Message = "User password not available";
                        result.Success = false;
                        result.Data = data;
                        return result;
                    }

                    const isvalidpass = await bcrypt.compare(
                        data.password,
                        storedHash,
                    );

                    if(!isvalidpass){
                        result.Message = "Wrong Password";
                        result.Success = false;
                        result.Data = data;
                        return result;
                    }
                    const userpayload = {
                        id:getuser.Data?.id,
                        email:getuser.Data?.email,
                        role:getuser.Data?.role
                    }
                    const { password: _password, resturants: _resturants, ...publicUser } = getuser.Data!;
                    result.Data = publicUser;
                    result.Message = "Success";
                    result.Token = this.jwt.sign(userpayload);
                    result.Success = true;
                    return result;
                }
                    result.Message = getuser.Message;
                    result.Data = data;
                    result.Success = false;
                    return result;
        }catch(e){
            result.Success = false;
            result.Data = data;
            result.Message = String(e);
        }
        return result;
    }
    async checktoken(id:string): Promise<Result<varification>> {
        const result = new Result<varification> 
        try{
            const getuser = await this.varRepo.findOne({where:{uid:id}});
            if(getuser == null){
                result.Success = false;
                result.Message = "No user Found token Is not valid";
                return result;
            }
            result.Data = getuser ;
            result.Message = "found" ;
           
        }catch(e){
            result.Success = false;
            result.Message = String(e);
        }
        return result;
    }

    async forgetpassword(email:string): Promise<Result<varification>> {
        const result = new Result<varification>();
        try{
            email = email.toLowerCase();
            const check = await this.userService.FIndbyemail(email);
            if(check.Data == null){
                result.Success = false;
                result.Message = "No user Found with this email";
                return result;
            } 
            else if( check.Success == false){
                result.Success = false;
                result.Message = check.Message;
                return result;
            }
            else if(check.Success == true && check.Data != null){
                const existingRequest = await this.verificationRequestService.checkexisting(check.Data.id, VerificationType.PASSWORD_RESET);
                if(existingRequest.Success && existingRequest.Data != null && existingRequest.Data.expiresAt && existingRequest.Data.expiresAt > new Date()){
                    result.Success = false;
                    result.Message = `A password reset request is already pending for this email. wait for some time (1 hour maximum) and request again.`;
                    return result;
                }
                const create = await this.verificationRequestService.createvarification({
                    userId: check.Data.id,
                    type: VerificationType.PASSWORD_RESET,
                    targetValue: email,
                    currentemail: email,
                    expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour from now
                });
                if(create.Success){
                    result.Data = {
                        email: email,
                        uid: create.Data?.token || '',
                        sendAt: new Date(),
                    };
                    result.Message = "Password reset request created. Please check your email.";
                    return result;
                }
            }
        }catch(e){
            result.Success = false;
            result.Message = String(e);
        }
        return result;
        }

    async test (){
        throw new BadRequestException("chi chi bad ")
    }
    }
