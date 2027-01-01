using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AccentSteps.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddDailyRecommendations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DailyRecommendations",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "text", nullable: false),
                    TargetLocale = table.Column<string>(type: "text", nullable: false),
                    PracticeDate = table.Column<DateOnly>(type: "date", nullable: false),
                    PassageId = table.Column<int>(type: "integer", nullable: false),
                    Phoneme = table.Column<string>(type: "text", nullable: true),
                    ReviewWordIds = table.Column<string[]>(type: "text[]", nullable: false),
                    NewWordId = table.Column<string>(type: "text", nullable: true),
                    CompletedWordIds = table.Column<string[]>(type: "text[]", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DailyRecommendations", x => new { x.UserId, x.TargetLocale, x.PracticeDate });
                    table.ForeignKey(
                        name: "FK_DailyRecommendations_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DailyRecommendations");
        }
    }
}
