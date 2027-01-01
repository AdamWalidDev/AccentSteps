using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AccentSteps.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddWordProgress : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "WordProgress",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "text", nullable: false),
                    TargetLocale = table.Column<string>(type: "text", nullable: false),
                    WordId = table.Column<string>(type: "text", nullable: false),
                    ReviewStage = table.Column<int>(type: "integer", nullable: false),
                    LastAssessedOn = table.Column<DateOnly>(type: "date", nullable: false),
                    LastAdvancedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    NextReviewDate = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WordProgress", x => new { x.UserId, x.TargetLocale, x.WordId });
                    table.CheckConstraint("CK_WordProgress_ReviewSchedule", "(\"ReviewStage\" BETWEEN 0 AND 3 AND \"NextReviewDate\" IS NOT NULL AND \"NextReviewDate\" > \"LastAssessedOn\") OR (\"ReviewStage\" = 4 AND \"NextReviewDate\" IS NULL)");
                    table.ForeignKey(
                        name: "FK_WordProgress_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_WordProgress_UserId_TargetLocale_NextReviewDate",
                table: "WordProgress",
                columns: new[] { "UserId", "TargetLocale", "NextReviewDate" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "WordProgress");
        }
    }
}
