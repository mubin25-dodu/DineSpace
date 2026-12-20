import { BadRequestException, Body, Controller , Delete, Get, Param, ParseFilePipeBuilder, ParseUUIDPipe, Patch, Post, Put, Req, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { RestaurantAnalytics, ResturantService } from './resturant.service';
import { Result } from 'src/SharedServices/Result';
import { ResturantDto } from './DTO/Resturant.Dto';
import { jwtGuard } from 'src/auth/jwtGuard.guard';
import { RolesGuard } from 'src/auth/Role/Roles.Guard';
import { Roles } from 'src/auth/Role/Roles.decorator';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Resturant } from './Entity/Resturant.entity';
import { PartialResturantDto } from './DTO/ParticalResturant.Dto';

@Controller('resturant')

export class ResturantController {
  constructor(private readonly resturantService: ResturantService) {} 
  @ApiBearerAuth('bearerAuth')
  @UseGuards(jwtGuard,RolesGuard)
  @Roles('owner')
  @Post("CreateResturant")
  async Addresturant(@Req() req:any, @Body() data:ResturantDto):Promise<Result<ResturantDto>>{
    data.ownerid = req.user.userId;
    return  await this.resturantService.addresturant(data);
  }

  @ApiBearerAuth('bearerAuth')
  @UseGuards(jwtGuard,RolesGuard)
  @Roles("owner")
  @Get("getMyresturants")
  async getall(@Req() req:any):Promise<Result<Resturant[]>>{
    return  await this.resturantService.getMyResturants(req.user);
  }


  @Get("getAllResturants")
  async getallres():Promise<Result<Resturant[]>>{
    console.log("getAllResturants called");
    return await this.resturantService.getall();
  }

  @Get("getResturentById/:id")
  async getById(@Param('id') id:string):Promise<Result<Resturant>>{
    return  await this.resturantService.FindbyID(id);
  }

  @UseGuards(jwtGuard,RolesGuard)
  @ApiBearerAuth('bearerAuth')
  @Roles('owner')
  @Patch("UpdateResturant")
  async Updateresturant( @Req() req:any , @Body() data:PartialResturantDto):Promise<Result<PartialResturantDto>>{
    return  await this.resturantService.Updateresturant(data , req.user);
  }

  @ApiBearerAuth('bearerAuth')
  @UseGuards(jwtGuard, RolesGuard)
  @Roles('admin')
  @Patch("BanUnbanResturant/:id")
  async toggleBan(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Result<Resturant>> {
    return this.resturantService.toggleBanById(id);
  }

  @ApiBearerAuth('bearerAuth')
  @UseGuards(jwtGuard, RolesGuard)
  @Roles('admin')
  @Get("AdminAnalytics/:resturentid")
  async getAdminAnalytics(
    @Param('resturentid', ParseUUIDPipe) resturentid: string,
  ): Promise<Result<RestaurantAnalytics>> {
    return this.resturantService.getAdminAnalytics(resturentid);
  }

  //anyone can search with term(name email phone address)
  @Get("searchResturants/:term")
  async search(@Param("term") term:string):Promise<Result<Resturant[]>>{
    const result = await this.resturantService.search(term);
    if (result.Data) {
      result.Data.forEach(resturant => {
        if (resturant.owner && 'password' in resturant.owner) {
          resturant.owner.password = '*****';
        }
      });
    }
    return result;
  }

  
  
    @ApiBearerAuth('bearerAuth')
    @UseGuards(jwtGuard, RolesGuard)
    @Roles('owner' , 'admin')
    @Delete("DeleteResturant/:Id")
    deletrResturent(@Param("Id") Id:string , @Req() req:any):Promise<Result<null>>{
      return this.resturantService.deleteresturant(req.user , Id);
  
    }

// @UseGuards(jwtGuard,RolesGuard)
//   @ApiBearerAuth('bearerAuth')
//   @Roles('owner')
//   @Post("uploadImages/:id")
//   @UseInterceptors(FilesInterceptor('file' , 2 ,{
//     storage: diskStorage({
//       destination:'./uploads',
//       filename: (req , file , cb)=>{
//         const filename = Date.now()+"-"+ file.originalname;
//         cb( null , filename);
//       }
//     }),
//     fileFilter:(res, file , cb)=>{
//       if(file.originalname.match(/^.*\.(jpg|jpeg|png)$/))
//       {
//         cb(null , true);
//       }else{
//         cb( new BadRequestException("Only Images with extention 'jpg' , 'jpeg' and 'png' are acceptable ") , false)
//       }
//     },
//     limits:{
//       fileSize:  3 * 1024 * 1024
//     }
//   }))
//   async uploadfiles( @UploadedFiles() file: Express.Multer.File[] , @Param() id:string , 
//   @Req() req:any):Promise<Result<Resturant | null>>{

//     const result = new Result<Resturant|null>;
//     if (!file || file === undefined) {
//       result.Message = "NO file was Uploaded";
//       result.Success = false;
//       return result;
//     }
//     console.log(file , id);
    
//     return await this.resturantService.Uploadfiles(file , id , fileEnum.Resturant , req.user.userId);
//   }
}
